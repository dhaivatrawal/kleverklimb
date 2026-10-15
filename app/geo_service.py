"""
GEO / AI-visibility measurement.

From a listing we generate several varied buyer queries, ask the AI what it
recommends for each, and measure whether the seller's brand/product appears
(and where). Runs are stored as a time series so a refresh shows the change
since last time (stock-ticker style).

HONEST SCOPE: this measures visibility across AI MODEL responses (what an AI
assistant recommends), not live search-engine rankings. When a search API is
configured (search_provider.enabled()), a future version can measure live
top results instead — that's the seam. Nothing here fabricates data: it records
the model's actual answers.
"""
from __future__ import annotations

import json
import re

from app.ai_clients import ask, default_provider
from app.db import GeoVisibilityRun, Listing, Workspace, get_session
from app.prompts import geo as geo_prompt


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


def _listing_text(listing: Listing) -> str:
    bullets = " ".join(listing.bullets or [])
    return " ".join(
        filter(None, [listing.title, bullets, listing.description, listing.keyword_block])
    )


def _mentions(text: str, needle: str) -> bool:
    if not needle:
        return False
    return needle.lower().strip() in (text or "").lower()


def generate_queries(listing_text: str, category: str, count: int = 6) -> list[str]:
    prompt = geo_prompt.build_queries(listing_text, category, count)
    try:
        raw = ask(default_provider(), prompt)
    except Exception:
        return []
    rows = _parse_json(raw, [])
    return [str(q).strip() for q in rows if str(q).strip()][:count] if isinstance(rows, list) else []


def _run_query(query: str, category: str) -> list[dict]:
    prompt = geo_prompt.build_recommend(query, category)
    try:
        raw = ask(default_provider(), prompt)
    except Exception:
        return []
    rows = _parse_json(raw, [])
    out = []
    if isinstance(rows, list):
        for i, r in enumerate(rows[:10]):
            if isinstance(r, dict) and r.get("name"):
                out.append({"rank": i + 1, "name": str(r["name"]).strip(), "why": r.get("why", "")})
    return out


def run_measurement(workspace_id: int, listing_id: int | None = None, query_count: int = 6) -> dict:
    """
    Run a full GEO measurement: generate queries, get AI recommendations per
    query, detect the seller's presence, aggregate, store, and diff vs the
    previous run for this listing/workspace.
    """
    session = get_session()
    ws = session.get(Workspace, workspace_id)
    if ws is None:
        session.close()
        raise ValueError("Workspace not found")
    listing = session.get(Listing, listing_id) if listing_id else None
    category = ws.category or "general"
    brand = (ws.brand_name or "").strip()
    listing_text = _listing_text(listing) if listing else (ws.usp or ws.brand_name or "")
    product_name = listing.product_name if listing else None

    # Fetch the previous run early (for diffing) before we add a new one.
    prev = (
        session.query(GeoVisibilityRun)
        .filter(
            GeoVisibilityRun.workspace_id == workspace_id,
            GeoVisibilityRun.listing_id == listing_id,
        )
        .order_by(GeoVisibilityRun.created_at.desc())
        .first()
    )
    prev_share = prev.share_of_recommendation if prev else None
    session.close()

    queries = generate_queries(listing_text, category, query_count)
    if not queries:
        return {"error": "Couldn't generate queries (AI unavailable). Try again."}

    results = []
    appearances = 0
    agg: dict[str, dict] = {}  # name -> {name, count, best_rank}
    for q in queries:
        recs = _run_query(q, category)
        seller_found = False
        seller_rank = None
        for r in recs:
            name = r["name"]
            # Aggregate across queries (best rank wins).
            key = name.lower()
            if key not in agg:
                agg[key] = {"name": name, "count": 0, "best_rank": r["rank"]}
            agg[key]["count"] += 1
            agg[key]["best_rank"] = min(agg[key]["best_rank"], r["rank"])
            # Seller presence?
            if _mentions(name, brand) or (product_name and _mentions(name, product_name)):
                seller_found = True
                seller_rank = r["rank"] if seller_rank is None else min(seller_rank, r["rank"])
        if seller_found:
            appearances += 1
        results.append(
            {
                "query": q,
                "recommendations": recs,
                "seller_found": seller_found,
                "seller_rank": seller_rank,
            }
        )

    share = round(100 * appearances / len(queries), 1) if queries else 0.0
    top_products = sorted(
        agg.values(), key=lambda x: (-x["count"], x["best_rank"])
    )[:10]

    # Persist the run.
    session = get_session()
    run = GeoVisibilityRun(
        workspace_id=workspace_id,
        listing_id=listing_id,
        queries=queries,
        results=results,
        top_products=top_products,
        share_of_recommendation=share,
        seller_appearances=appearances,
        query_count=len(queries),
        provider=default_provider(),
        prompt_version=geo_prompt.RECOMMEND_VERSION,
        source="ai_model",
    )
    session.add(run)
    session.commit()
    run_id = run.id
    created = run.created_at.isoformat() if run.created_at else None
    session.close()

    change = None
    if prev_share is not None:
        change = round(share - prev_share, 1)

    return {
        "id": run_id,
        "created_at": created,
        "brand": brand,
        "product_name": product_name,
        "queries": queries,
        "results": results,
        "top_products": top_products,
        "share_of_recommendation": share,
        "seller_appearances": appearances,
        "query_count": len(queries),
        "previous_share": prev_share,
        "change_since_last": change,   # +/- percentage points, like a stock move
        "source": "ai_model",
        "label": (
            "Measured across AI model responses (what an AI assistant recommends) "
            "— not live search-engine rankings."
        ),
    }


def history(workspace_id: int, listing_id: int | None = None, limit: int = 20) -> list[dict]:
    """Time series of share-of-recommendation for the sparkline/trend."""
    session = get_session()
    q = session.query(GeoVisibilityRun).filter(
        GeoVisibilityRun.workspace_id == workspace_id
    )
    if listing_id is not None:
        q = q.filter(GeoVisibilityRun.listing_id == listing_id)
    rows = q.order_by(GeoVisibilityRun.created_at.asc()).limit(limit).all()
    out = [
        {
            "id": r.id,
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "share_of_recommendation": r.share_of_recommendation,
            "seller_appearances": r.seller_appearances,
            "query_count": r.query_count,
        }
        for r in rows
    ]
    session.close()
    return out
