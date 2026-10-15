"""
Competitor Analysis service.

Combines:
  - competitor sourcing (pasted | AI-suggested | real search API when configured)
  - transparent heuristic SEO + GEO/UK scores (from scoring.py)
  - AI-generated gaps, optimisation steps, market keyword table, UK suggestions
  - UK compliance (sample table) + VAT + missing-cert detection

All AI-derived market data is illustrative and labelled as such.
"""
from __future__ import annotations

import json
import re

from app import scoring, search_provider
from app.ai_clients import ask, default_provider
from app.config import settings
from app.db import Competitor, CompetitorAnalysis, Workspace, get_session
from app.uk_rules import (
    COMPLIANCE_REVIEW_STATUS,
    get_compliance_flags,
)
from app import vat_rules


def _parse_json(raw: str, fallback):
    if not raw:
        return fallback
    fenced = re.search(r"```(?:json)?\s*([\[{].*[\]}])\s*```", raw, flags=re.DOTALL)
    candidate = fenced.group(1) if fenced else raw
    if not fenced:
        m = re.search(r"[\[{].*[\]}]", candidate, flags=re.DOTALL)
        if m:
            candidate = m.group(0)
    try:
        return json.loads(candidate)
    except Exception:
        return fallback


def suggest_competitors(ws: Workspace, product_desc: str) -> dict:
    """
    AI-suggested competitors + buyer search terms (labelled not-live). Used when
    the user didn't paste competitor text and no search API is configured.
    """
    prompt = (
        "For a UK e-commerce product, suggest likely competitors and the search "
        "phrases UK buyers commonly type to find products like it. Base this on "
        "general market knowledge (this is NOT live search data).\n\n"
        f"Category: {ws.category}\nBrand: {ws.brand_name}\n"
        f"Product: {product_desc}\n\n"
        "Return ONLY JSON: {\"competitors\": [\"...\"], \"buyer_searches\": [\"...\"]}"
    )
    try:
        raw = ask(default_provider(), prompt)
    except Exception as exc:  # noqa: BLE001
        return {"competitors": [], "buyer_searches": [], "error": str(exc)}
    data = _parse_json(raw, {"competitors": [], "buyer_searches": []})
    data.setdefault("competitors", [])
    data.setdefault("buyer_searches", [])
    return data


def market_keyword_table(ws: Workspace, product_desc: str) -> list[dict]:
    """
    Illustrative table of keywords/attributes common to currently strong
    listings in this category. AI-generated, labelled illustrative in the UI.
    """
    prompt = (
        "List 8 keywords/attributes that strong, high-ranking UK listings in "
        "this category typically emphasise, with a one-line reason each. This "
        "is illustrative market knowledge, not live ranking data.\n\n"
        f"Category: {ws.category}\nProduct: {product_desc}\n\n"
        "Return ONLY JSON array: "
        "[{\"keyword\": \"...\", \"why_it_works\": \"...\"}]"
    )
    try:
        raw = ask(default_provider(), prompt)
    except Exception:
        return []
    rows = _parse_json(raw, [])
    return rows if isinstance(rows, list) else []


def _gaps_and_steps(your_text: str, competitor_texts: list[str], category: str = "") -> dict:
    """AI comparison for concrete gaps + prioritised optimisation steps.
    When no real competitor text is available, uses category best-practice benchmarks."""
    real_competitors = [t for t in competitor_texts if t and len(t) > 40]
    if real_competitors:
        competitors_block = "\n\n".join(f"COMPETITOR {i+1}:\n{t}" for i, t in enumerate(real_competitors))
        comparison_instruction = (
            "Compare the seller's UK listing against the competitor listing(s). "
            "Identify concrete, specific gaps (attributes/claims competitors include "
            "that the seller doesn't) and give prioritised, actionable optimisation steps."
        )
    else:
        competitors_block = ""
        comparison_instruction = (
            f"Analyse the seller's UK listing against best-practice standards for "
            f"the '{category or 'e-commerce'}' category. "
            "Identify what a top-performing listing in this category typically includes "
            "that this listing is missing, and give prioritised actionable optimisation steps."
        )
    prompt = (
        f"{comparison_instruction} Be specific, not generic.\n\n"
        f"SELLER LISTING:\n{your_text}\n\n"
        + (f"{competitors_block}\n\n" if competitors_block else "")
        + "Return ONLY JSON: {\"gaps\": [\"...\"], \"steps\": [\"...\"], "
          "\"uk_suggestions\": [\"...\"]}"
    )
    try:
        raw = ask(default_provider(), prompt)
    except Exception as exc:  # noqa: BLE001
        return {"gaps": [], "steps": [], "uk_suggestions": [], "error": str(exc)}
    data = _parse_json(raw, {"gaps": [], "steps": [], "uk_suggestions": []})
    for k in ("gaps", "steps", "uk_suggestions"):
        data.setdefault(k, [])
    return data


def _strategic_insights(ws: Workspace, your_text: str, competitor_texts: list[str]) -> dict:
    """
    Three strategic lenses on top of the tactical gaps/steps:
      - market_gaps: unmet needs / underserved segments / angles not covered
      - competitor_weaknesses: exploitable weak points in competitor listings
      - pricing_strategy: how the seller's price positioning compares + advice
    """
    competitors = "\n\n".join(
        f"COMPETITOR {i+1}:\n{t}" for i, t in enumerate(competitor_texts) if t
    )
    prompt = (
        "You are a UK e-commerce market strategist. Using the seller's listing, "
        "their brand context, and the competitor information, produce three "
        "strategic analyses. Be specific and actionable; base pricing on the "
        "seller's budget tier and any prices mentioned. This is strategic "
        "reasoning, not live market data.\n\n"
        f"BRAND CONTEXT:\nBrand: {ws.brand_name}\nCategory: {ws.category}\n"
        f"Budget tier: {ws.budget_tier}\nTarget audience: {ws.target_audience}\n"
        f"USP: {ws.usp or 'not stated'}\n\n"
        f"SELLER LISTING:\n{your_text}\n\n{competitors}\n\n"
        "Return ONLY JSON with these keys:\n"
        "{\n"
        '  "market_gaps": ["unmet needs / underserved segments / angles rivals miss"],\n'
        '  "competitor_weaknesses": ["specific exploitable weak points in the competition"],\n'
        '  "pricing_strategy": {\n'
        '     "positioning": "one-line read of where the seller sits vs the market",\n'
        '     "recommendations": ["concrete pricing actions"]\n'
        "  }\n"
        "}"
    )
    fallback = {
        "market_gaps": [],
        "competitor_weaknesses": [],
        "pricing_strategy": {"positioning": "", "recommendations": []},
    }
    try:
        raw = ask(default_provider(), prompt)
    except Exception as exc:  # noqa: BLE001
        return {**fallback, "error": str(exc)}
    data = _parse_json(raw, fallback)
    data.setdefault("market_gaps", [])
    data.setdefault("competitor_weaknesses", [])
    ps = data.get("pricing_strategy") or {}
    if not isinstance(ps, dict):
        ps = {"positioning": str(ps), "recommendations": []}
    ps.setdefault("positioning", "")
    ps.setdefault("recommendations", [])
    data["pricing_strategy"] = ps
    return data


def _missing_certs(your_text: str, competitor_texts: list[str]) -> list[str]:
    """Certs/warnings present in competitor text but not the seller's."""
    cert_terms = ["ukca", "ce mark", "warranty", "guarantee", "certified", "bs ", "iso "]
    yours = your_text.lower()
    found = set()
    for t in competitor_texts:
        tl = (t or "").lower()
        for term in cert_terms:
            if term in tl and term not in yours:
                found.add(term.strip())
    return sorted(found)


def analyze(workspace_id: int, your_text: str, competitor_texts: list[str] | None = None) -> dict:
    """
    Run a full competitor analysis. `competitor_texts` optional:
      - provided        -> source "pasted"
      - search enabled  -> source "search_api"
      - otherwise       -> AI-suggested competitors, source "ai_suggested"
    """
    session = get_session()
    ws = session.get(Workspace, workspace_id)
    if ws is None:
        session.close()
        raise ValueError(f"Workspace {workspace_id} not found")

    competitor_texts = [t for t in (competitor_texts or []) if t and t.strip()]
    source = "pasted"
    ai_suggested = None

    if not competitor_texts:
        if search_provider.enabled():
            source = "search_api"
            try:
                results = search_provider.find_competitors(
                    ws.keywords or ws.category or ws.brand_name, ws.country
                )
                competitor_texts = [r.get("snippet", "") for r in results]
            except Exception:
                source = "ai_suggested"
        else:
            source = "ai_suggested"

        if source == "ai_suggested":
            ai_suggested = suggest_competitors(ws, your_text)
            # Use the suggested competitor names/searches as comparison signal.
            competitor_texts = [
                ", ".join(ai_suggested.get("competitors", [])),
                ", ".join(ai_suggested.get("buyer_searches", [])),
            ]

    # --- Transparent heuristic scores ---
    keywords = [k.strip() for k in (ws.keywords or "").split(",") if k.strip()]
    seo = scoring.seo_score(your_text, keywords)
    geo = scoring.geo_score(your_text)

    # --- AI gaps / steps / suggestions ---
    analysis = _gaps_and_steps(your_text, competitor_texts, ws.category or "")
    market = market_keyword_table(ws, your_text)
    strategy = _strategic_insights(ws, your_text, competitor_texts)

    # --- Compliance ---
    compliance_flags = get_compliance_flags(ws.category or "")
    compliance_status = COMPLIANCE_REVIEW_STATUS.get(ws.category or "", "not_available")
    # VAT via the rule-library evaluator. Establishment status is unknown here
    # (the workspace doesn't capture it yet), so return the general rule set with
    # draft/review status; the UI can refine with real inputs later.
    vat = vat_rules.evaluate_vat(
        establishment_status=vat_rules.UNKNOWN, sells_via_marketplace=True
    )
    missing_certs = _missing_certs(your_text, competitor_texts)

    num_fixes = len(analysis.get("steps", [])) or len(analysis.get("gaps", []))
    projected = scoring.projected_score(seo, min(num_fixes, 4))

    # --- Chart-ready data ---
    attr_cov = scoring.attribute_coverage(your_text)
    charts = {
        # New names (listing_quality / ai_readiness) + legacy keys for compat.
        "score_breakdown": {
            "listing_quality": seo,
            "ai_readiness": geo,
            "projected_quality": projected,
            "seo": seo,          # legacy alias
            "geo": geo,          # legacy alias
            "projected_seo": projected,
        },
        "attribute_coverage": {k: int(v) for k, v in attr_cov.items()},
    }

    result = {
        "competitor_source": source,
        "ai_suggested": ai_suggested,
        # Renamed public scores (Phase 1 §8).
        "listing_quality_score": seo,
        "ai_readiness_score": geo,
        # Legacy keys kept so nothing breaks mid-migration.
        "seo_score": seo,
        "geo_score": geo,
        "score_label": scoring.SCORE_DISCLAIMER,
        "score_labels": scoring.SCORE_LABELS,
        "projected_score": projected,
        "gaps": analysis.get("gaps", []),
        "steps": analysis.get("steps", []),
        "uk_suggestions": analysis.get("uk_suggestions", []),
        "market_gaps": strategy.get("market_gaps", []),
        "competitor_weaknesses": strategy.get("competitor_weaknesses", []),
        "pricing_strategy": strategy.get("pricing_strategy", {"positioning": "", "recommendations": []}),
        # market_table is illustrative/sample — only shown in DEMO_MODE.
        "market_table": market if settings.DEMO_MODE else [],
        "market_table_label": "Illustrative, AI-generated — not live ranking data.",
        "market_table_unavailable": (
            None if settings.DEMO_MODE
            else "Market keyword benchmarks require licensed data — not enabled."
        ),
        "demo_mode": settings.DEMO_MODE,
        "compliance": {
            "category": ws.category,
            "flags": compliance_flags,
            "review_status": compliance_status,
            "vat": vat,
            "missing_certs": missing_certs,
        },
        "charts": charts,
    }
    if "error" in analysis:
        result["error"] = analysis["error"]

    session.add(
        CompetitorAnalysis(
            workspace_id=workspace_id,
            your_text=your_text,
            competitor_texts=competitor_texts,
            competitor_source=source,
            seo_score=seo,
            geo_score=geo,
            gaps=result["gaps"],
            steps=result["steps"],
            projected_score=projected,
            market_table=market,
        )
    )
    session.commit()
    session.close()
    return result
