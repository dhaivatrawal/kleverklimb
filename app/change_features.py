"""
Pure listing change-feature extractor (Part B).

`extract_features(old, new)` returns a list[str] of named features that changed
between two listing content snapshots. Pure function — no I/O, no LLM calls.

Features are categorical identifiers used as keys in the attribution model.
Adding new features here automatically propagates to attribution and learning.
"""
from __future__ import annotations

import re


def _text(content: dict, key: str) -> str:
    val = (content or {}).get(key, "")
    if isinstance(val, list):
        return " ".join(val)
    return str(val or "")


def _bullet_list(content: dict) -> list[str]:
    v = (content or {}).get("bullets", [])
    if isinstance(v, list):
        return [str(b) for b in v]
    if isinstance(v, str):
        return [b.strip() for b in v.splitlines() if b.strip()]
    return []


# ---------------------------------------------------------------------------
# Individual feature detectors — each returns a feature string or None.
# ---------------------------------------------------------------------------

def _benefit_led_title(old: dict, new: dict) -> str | None:
    """Title starts with a benefit verb (Perfect, Great, Ideal, Best, etc.)."""
    BENEFIT_STARTS = re.compile(
        r"^(perfect|great|ideal|best|ultimate|essential|top|superior|premium|luxurious|"
        r"brilliant|excellent|outstanding|incredible|unbeatable|unrivalled)", re.I
    )
    old_benefit = bool(BENEFIT_STARTS.match(_text(old, "title").strip()))
    new_benefit = bool(BENEFIT_STARTS.match(_text(new, "title").strip()))
    if new_benefit and not old_benefit:
        return "benefit_led_title"
    return None


def _title_length_band(old: dict, new: dict) -> str | None:
    """Title length moved between bands: short (<60), medium (60–120), long (>120)."""
    def band(t: str) -> str:
        n = len(t)
        if n < 60:
            return "short"
        if n <= 120:
            return "medium"
        return "long"
    ob = band(_text(old, "title"))
    nb = band(_text(new, "title"))
    if ob != nb:
        return f"title_length_band:{nb}"
    return None


def _keyword_in_first_60(old: dict, new: dict) -> str | None:
    """A seed keyword was added to the first 60 chars of the title."""
    # Heuristic: the first 60 chars gained more words than before.
    old_start = _text(old, "title")[:60].lower()
    new_start = _text(new, "title")[:60].lower()
    old_words = set(re.findall(r"[a-z]{4,}", old_start))
    new_words = set(re.findall(r"[a-z]{4,}", new_start))
    if new_words - old_words:
        return "keyword_in_first_60_chars"
    return None


def _size_guide_in_bullets(old: dict, new: dict) -> str | None:
    SIZE_PATTERN = re.compile(r"size|uk\s*\d|cm|inches?|waist|chest|height|fits", re.I)
    old_has = any(SIZE_PATTERN.search(b) for b in _bullet_list(old))
    new_has = any(SIZE_PATTERN.search(b) for b in _bullet_list(new))
    if new_has and not old_has:
        return "size_guide_in_top_bullets"
    return None


def _gift_messaging(old: dict, new: dict) -> str | None:
    GIFT_PATTERN = re.compile(r"gift|present|birthday|christmas|occasion", re.I)
    old_text = _text(old, "description") + " ".join(_bullet_list(old))
    new_text = _text(new, "description") + " ".join(_bullet_list(new))
    if GIFT_PATTERN.search(new_text) and not GIFT_PATTERN.search(old_text):
        return "gift_messaging"
    return None


def _price_in_title(old: dict, new: dict) -> str | None:
    PRICE = re.compile(r"£\d|under \d|only \d|\d+p\b", re.I)
    if PRICE.search(_text(new, "title")) and not PRICE.search(_text(old, "title")):
        return "price_in_title"
    return None


def _description_length_band(old: dict, new: dict) -> str | None:
    def band(t: str) -> str:
        words = len(t.split())
        if words < 50:
            return "short"
        if words <= 150:
            return "medium"
        return "long"
    ob = band(_text(old, "description"))
    nb = band(_text(new, "description"))
    if ob != nb:
        return f"description_length_band:{nb}"
    return None


def _bullet_count(old: dict, new: dict) -> str | None:
    ob = len(_bullet_list(old))
    nb = len(_bullet_list(new))
    if ob != nb:
        return f"bullet_count:{nb}"
    return None


# ---------------------------------------------------------------------------
# Claim features (require claim lists passed separately)
# ---------------------------------------------------------------------------

def _claim_changes(
    old_claims: list[str], new_claims: list[str]
) -> list[str]:
    """Return claim_added:<type> and claim_removed:<type> features."""
    old_set = set(old_claims or [])
    new_set = set(new_claims or [])
    features = []
    for ct in new_set - old_set:
        features.append(f"claim_added:{ct}")
    for ct in old_set - new_set:
        features.append(f"claim_removed:{ct}")
    return features


# ---------------------------------------------------------------------------
# Public interface
# ---------------------------------------------------------------------------

_DETECTORS = [
    _benefit_led_title,
    _title_length_band,
    _keyword_in_first_60,
    _size_guide_in_bullets,
    _gift_messaging,
    _price_in_title,
    _description_length_band,
    _bullet_count,
]


def extract_features(
    old_content: dict,
    new_content: dict,
    old_claim_types: list[str] | None = None,
    new_claim_types: list[str] | None = None,
) -> list[str]:
    """
    Return a list of named change features between two listing content snapshots.
    Pure function: same inputs → same output. No I/O, no LLM calls.

    old_content / new_content: dicts with keys title, bullets, description, keyword_block.
    old_claim_types / new_claim_types: list of claim_type strings (e.g. "certification").
    """
    features: list[str] = []
    for detector in _DETECTORS:
        result = detector(old_content, new_content)
        if result:
            features.append(result)
    features.extend(_claim_changes(old_claim_types or [], new_claim_types or []))
    return sorted(set(features))
