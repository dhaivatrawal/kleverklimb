"""
Pure heuristic scoring — no AI, no network, fully deterministic and testable.

These produce INTERNAL QUALITY SCORES (0-100), not live marketplace ranks. The
UI must label them as such. The value is a transparent, explainable signal of
how complete and UK-localised a listing is, and where the quick wins are.
"""
from __future__ import annotations

import re

# Attributes that strong e-commerce listings tend to include. Presence of each
# contributes to the SEO/completeness score.
_ATTRIBUTE_SIGNALS = {
    "material": [r"\bmaterial\b", r"\bcotton\b", r"\bmerino\b", r"\bwool\b", r"\bleather\b", r"\bsteel\b", r"\bplastic\b"],
    "dimensions/size": [r"\bsize\b", r"\bdimension", r"\b\d+\s?(cm|mm|inch|in|m)\b", r"\bsmall\b|\bmedium\b|\blarge\b"],
    "care/usage": [r"\bwash", r"\bcare\b", r"\bmaintenance\b", r"\bhow to use\b"],
    "compatibility/fit": [r"\bcompatible\b", r"\bfits\b", r"\bfor use with\b"],
    "warranty/guarantee": [r"\bwarranty\b", r"\bguarantee\b", r"\breturns?\b"],
    "certification": [r"\bukca\b", r"\bce mark", r"\bcertified\b", r"\bstandard\b", r"\bbs\s?\d+\b"],
    "quantity/pack": [r"\bpack of\b", r"\bset of\b", r"\bx\d+\b", r"\bcount\b"],
    "benefit": [r"\bperfect for\b", r"\bideal\b", r"\bhelps\b", r"\bimproves\b", r"\bprevents\b"],
}

# UK-localisation signals for the GEO score.
_UK_SIGNALS = {
    "gbp_pricing": [r"£\s?\d", r"\bgbp\b", r"\bpounds?\b"],
    "uk_spelling": [r"\bcolour\b", r"\bfibre\b", r"\bcosy\b", r"\bmetre\b", r"\bcentre\b", r"\borganis"],
    "uk_terms": [r"\buk\b", r"\bbritish\b", r"\bengland\b|\bscotland\b|\bwales\b", r"\broyal mail\b", r"\bnext[- ]day\b"],
    "uk_compliance": [r"\bukca\b", r"\bvat\b", r"\bhmrc\b", r"\btrading standards\b"],
}


def _hits(text: str, patterns: list[str]) -> bool:
    return any(re.search(p, text, flags=re.IGNORECASE) for p in patterns)


def attribute_coverage(text: str) -> dict[str, bool]:
    """Which listing attributes are present. Used for gaps + scoring + charts."""
    return {name: _hits(text, pats) for name, pats in _ATTRIBUTE_SIGNALS.items()}


def uk_coverage(text: str) -> dict[str, bool]:
    """Which UK-localisation signals are present."""
    return {name: _hits(text, pats) for name, pats in _UK_SIGNALS.items()}


def seo_score(text: str, keywords: list[str] | None = None) -> int:
    """
    Internal completeness/SEO score 0-100. Blends:
      - length adequacy (a listing that's too short scores low)
      - attribute coverage (materials, size, warranty, etc.)
      - keyword presence (if provided)
      - structure (presence of multiple sentences/bullets)
    """
    text = (text or "").strip()
    if not text:
        return 0

    words = re.findall(r"\w+", text)
    n_words = len(words)

    # Length: ramps up to ~120 words, capped.
    length_score = min(n_words / 120.0, 1.0) * 30  # up to 30 pts

    # Attribute coverage: up to 45 pts.
    cov = attribute_coverage(text)
    attr_score = (sum(cov.values()) / len(cov)) * 45

    # Keyword presence: up to 15 pts.
    kw_score = 0.0
    if keywords:
        present = sum(1 for k in keywords if k and k.lower() in text.lower())
        kw_score = (present / len(keywords)) * 15

    # Structure: up to 10 pts for having several sentences / line breaks.
    sentences = len(re.split(r"[.!?\n]", text))
    structure_score = min(sentences / 5.0, 1.0) * 10

    total = length_score + attr_score + kw_score + structure_score
    return int(round(min(total, 100)))


def geo_score(text: str) -> int:
    """Internal UK-localisation score 0-100 from UK signal coverage."""
    text = (text or "").strip()
    if not text:
        return 0
    cov = uk_coverage(text)
    return int(round((sum(cov.values()) / len(cov)) * 100))


# --- Public, renamed score names (Phase 1 §8) ------------------------------
# These are the names used across API/UI. Both are INTERNAL QUALITY SIGNALS,
# not marketplace or AI-assistant rankings. Old names kept as thin aliases so
# existing callers/tests don't break.

def listing_quality_score(text: str, keywords: list[str] | None = None) -> int:
    """Internal 'Listing quality score' (0-100). Formerly seo_score."""
    return seo_score(text, keywords)


def ai_readiness_score(text: str) -> int:
    """Internal 'AI-readiness score' (0-100). Formerly geo_score."""
    return geo_score(text)


# Human-readable labels + disclaimer, shared by API/UI copy.
SCORE_LABELS = {
    "listing_quality": "Listing quality score",
    "ai_readiness": "AI-readiness score",
}
SCORE_DISCLAIMER = (
    "Internal quality signals (0-100) — not marketplace or AI-assistant rankings."
)


def missing_attributes(your_text: str, competitor_text: str) -> list[str]:
    """Attributes present in a competitor's listing but absent from the user's."""
    yours = attribute_coverage(your_text)
    theirs = attribute_coverage(competitor_text or "")
    return [name for name in yours if theirs.get(name) and not yours[name]]


def projected_score(current: int, num_fixes: int) -> int:
    """
    Estimate the score after applying the top fixes. Each fix yields a
    diminishing bump. Cap at 100 — a fully-optimised listing can score 100.
    """
    projected = current
    bump = 12
    for _ in range(max(num_fixes, 0)):
        projected += bump
        bump = max(bump - 2, 3)
    return int(min(projected, 100))
