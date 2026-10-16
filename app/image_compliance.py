"""
Product-image analysis for listing generation.

When a seller uploads product photos while generating a listing, we use Claude
vision to read the packaging — product text, ingredients/nutrition, and
hazard/safety warnings — and then check those against the category's compliance
requirements. The result drives personalised copy and a compliance checklist
where each requirement is ticked if the packaging already satisfies it.

Vision extraction is best-effort (it reads what's legible in the photo), so the
output is always presented as "detected", not guaranteed.
"""
from __future__ import annotations

import json
import re

from app.ai_clients import ask_anthropic_vision
from app.config import settings

VISION_PROMPT = """You are a UK product-compliance assistant. Look at the product packaging image(s) and extract ONLY what is actually visible. Do not guess or invent.

Return ONLY valid JSON with these keys:
{
  "product_text": "any product name/description text visible on the pack",
  "ingredients": "ingredients or materials list if visible, else empty string",
  "nutrition": "nutrition info if visible (for food), else empty string",
  "warnings": ["each distinct safety/hazard/age warning you can read, verbatim or closely paraphrased"],
  "markings": ["certification/compliance marks visible, e.g. UKCA, CE, UKNI, recycling, lion mark"],
  "age_suitability": "any age suitability text, e.g. '3+' or 'not suitable for children under 36 months', else empty string"
}
No commentary, JSON only."""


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


def extract_from_images(images: list[tuple[str, bytes]]) -> dict:
    """
    Run Claude vision on the uploaded product photos and return the structured
    packaging extraction. Returns {} on failure (caller treats as 'no data').
    """
    if not images:
        return {}
    try:
        raw = ask_anthropic_vision(VISION_PROMPT, images)
    except Exception as exc:  # noqa: BLE001
        return {"error": str(exc)}
    data = _parse_json(raw, {})
    if not isinstance(data, dict):
        return {}
    # Normalise
    data.setdefault("product_text", "")
    data.setdefault("ingredients", "")
    data.setdefault("nutrition", "")
    data.setdefault("warnings", [])
    data.setdefault("markings", [])
    data.setdefault("age_suitability", "")
    if not isinstance(data["warnings"], list):
        data["warnings"] = [str(data["warnings"])]
    if not isinstance(data["markings"], list):
        data["markings"] = [str(data["markings"])]
    return data


def _text_blob(extraction: dict) -> str:
    """Flatten everything the vision model read into one lowercase string."""
    parts = [
        extraction.get("product_text", ""),
        extraction.get("ingredients", ""),
        extraction.get("nutrition", ""),
        extraction.get("age_suitability", ""),
        " ".join(extraction.get("warnings", []) or []),
        " ".join(extraction.get("markings", []) or []),
    ]
    return " ".join(p for p in parts if p).lower()


# Keywords that indicate a given compliance requirement is addressed on the pack.
# Pure heuristic matching — deterministic, no LLM — so the tick is explainable.
REQUIREMENT_SIGNALS: dict[str, list[str]] = {
    "ukca_marking": ["ukca", "ukni"],
    "ce_marking": ["ce mark", " ce ", "ce marking"],
    "choking_hazard": ["choking", "small parts", "small part", "under 3", "under 36 months",
                        "not suitable for children under", "3.5 cm", "3.5cm", "35mm", "35 mm"],
    "age_warning": ["age", "3+", "months", "years", "suitable for ages", "not suitable for children"],
    "allergen_info": ["allergen", "allergy", "contains:", "may contain", "nuts", "gluten"],
    "ingredients_listed": ["ingredients", "composition", "made from", "material:"],
    "nutrition_declared": ["energy", "kcal", "kj", "fat", "saturates", "carbohydrate", "protein", "salt"],
    "fire_safety_label": ["bs 5852", "fire", "flammab", "keep away from fire"],
    "weee_battery": ["weee", "crossed-out wheelie", "battery", "recycle"],
}


def match_requirements(extraction: dict, category: str | None,
                       approved_rules: list[dict]) -> list[dict]:
    """
    For each approved compliance rule in the category, decide whether the
    packaging appears to satisfy it, based on what vision read. Returns a
    checklist the UI renders with ✓ / ✗ / ? per rule.

    status: 'met'       — a clear signal for this requirement was found
            'not_found' — no signal found (seller should check)
            'na'        — couldn't assess
    """
    blob = _text_blob(extraction)
    checklist = []
    for rule in approved_rules or []:
        text = (rule.get("rule_text") or "").lower()
        # Which requirement signals are relevant to this rule's text?
        relevant_signals: list[str] = []
        for req, _signals in REQUIREMENT_SIGNALS.items():
            key_terms = req.replace("_", " ").split()
            if any(kt in text for kt in key_terms) or _rule_mentions(text, req):
                relevant_signals.extend(REQUIREMENT_SIGNALS[req])
        met = any(sig.strip() and sig.strip() in blob for sig in relevant_signals)
        checklist.append({
            "rule_id": rule.get("id"),
            "rule_text": rule.get("rule_text"),
            "legal_basis": rule.get("legal_basis"),
            "status": "met" if met else ("not_found" if relevant_signals else "na"),
            "matched_signals": [s.strip() for s in relevant_signals if s.strip() and s.strip() in blob],
        })
    return checklist


def _rule_mentions(rule_text: str, requirement: str) -> bool:
    """Map a requirement to phrases likely to appear in its rule text."""
    mapping = {
        "ukca_marking": ["ukca", "conformity"],
        "ce_marking": ["ce mark"],
        "choking_hazard": ["choking", "small parts", "under 3", "under 36"],
        "age_warning": ["age", "suitability", "children"],
        "allergen_info": ["allergen", "ingredient"],
        "ingredients_listed": ["ingredient", "composition", "fibre", "material"],
        "nutrition_declared": ["nutrition", "pre-packed"],
        "fire_safety_label": ["fire", "flammab", "furniture"],
        "weee_battery": ["batter", "weee", "disposal", "waste"],
    }
    return any(p in rule_text for p in mapping.get(requirement, []))


def build_compliance_note(extraction: dict, checklist: list[dict]) -> str:
    """
    A human-readable compliance note summarising met vs. to-check requirements,
    suitable to prepend/merge into the listing's compliance_note.
    """
    if not checklist:
        return ""
    met = [c for c in checklist if c["status"] == "met"]
    todo = [c for c in checklist if c["status"] == "not_found"]
    lines = []
    for c in met:
        lines.append(f"✓ Requirement met (detected on packaging): {c['rule_text']}")
    for c in todo:
        lines.append(f"• Please verify on pack: {c['rule_text']}")
    return "\n".join(lines)
