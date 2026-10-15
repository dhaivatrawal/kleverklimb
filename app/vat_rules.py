"""
UK VAT rule evaluator — PURE, deterministic, no LLM.

Replaces the old single-threshold `check_vat_threshold`. Loads draft rule
entries from rules/uk/vat.yaml and returns which apply to a seller's situation,
each carrying its review_status so the UI can show "Pending accountant or
solicitor review". This is not tax advice.
"""
from __future__ import annotations

import os
from functools import lru_cache

import yaml

_RULES_PATH = os.path.join(
    os.path.dirname(os.path.dirname(__file__)), "rules", "uk", "vat.yaml"
)

# Establishment status the caller can pass.
UK_ESTABLISHED = "uk_established"
OVERSEAS_NO_ESTABLISHMENT = "overseas_no_uk_establishment"
UNKNOWN = "unknown"


@lru_cache(maxsize=1)
def _load_rules() -> list[dict]:
    try:
        with open(_RULES_PATH, "r", encoding="utf-8") as f:
            data = yaml.safe_load(f) or {}
        return data.get("rules", [])
    except FileNotFoundError:
        return []


def _rule_matches(rule: dict, establishment_status: str, sells_via_marketplace: bool) -> bool:
    cond = rule.get("conditions", {}) or {}
    if "establishment_status" in cond:
        if cond["establishment_status"] != establishment_status:
            return False
    if "sells_via_marketplace" in cond:
        if bool(cond["sells_via_marketplace"]) != bool(sells_via_marketplace):
            return False
    return True


def evaluate_vat(
    establishment_status: str = UNKNOWN,
    annual_uk_sales_gbp: float | None = None,
    sells_via_marketplace: bool = False,
) -> dict:
    """
    Return applicable VAT rule entries for the seller's situation.

    Output shape:
      {
        "applicable": [ {rule_id, title, requirement_detail, severity,
                         legal_reference, source_url, review_status,
                         threshold_gbp, approaching_threshold(bool|None)} ],
        "disclaimer": "...",
        "all_draft": bool,
      }
    Pure function: same inputs → same output. No LLM, no network.
    """
    rules = _load_rules()
    applicable = []
    for r in rules:
        if not _rule_matches(r, establishment_status, sells_via_marketplace):
            continue
        threshold = r.get("threshold_gbp")
        approaching = None
        if threshold and annual_uk_sales_gbp is not None and threshold > 0:
            approaching = annual_uk_sales_gbp >= threshold * 0.9
        applicable.append(
            {
                "rule_id": r.get("rule_id"),
                "title": r.get("title"),
                "requirement_detail": " ".join((r.get("requirement_detail") or "").split()),
                "severity": r.get("severity"),
                "legal_reference": r.get("legal_reference"),
                "source_url": r.get("source_url"),
                "review_status": r.get("review_status", "draft"),
                "threshold_gbp": threshold,
                "approaching_threshold": approaching,
            }
        )
    return {
        "applicable": applicable,
        "disclaimer": (
            "Not tax advice. VAT rules shown are DRAFT and pending accountant or "
            "solicitor review. Verify your position with HMRC or an accountant."
        ),
        "all_draft": all(a["review_status"] == "draft" for a in applicable) if applicable else True,
    }
