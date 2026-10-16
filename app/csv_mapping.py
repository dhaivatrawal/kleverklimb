"""
Sales-CSV column auto-detection.

Sellers export sales from different marketplaces (Amazon, Etsy, eBay, Shopify,
or their own spreadsheets) and every one uses different column headers. This
module maps whatever headers a file has onto the canonical fields the learning
engine needs — date, sku, units, revenue, sessions, marketplace — using a
dictionary of known aliases. Pure functions, no I/O, so they're easy to test.

If auto-detection can't find a field, the UI falls back to manual mapping.
"""
from __future__ import annotations

# Canonical field -> list of known header aliases (lower-cased, compared loosely).
FIELD_ALIASES: dict[str, list[str]] = {
    "date": [
        "date", "order date", "purchase date", "sale date", "day",
        "date/time", "transaction date", "period", "report date",
    ],
    "sku": [
        "sku", "seller sku", "merchant sku", "sku code", "item sku",
        "product sku", "asin", "listing id", "variation sku", "style number",
        "custom label", "custom label (sku)",
    ],
    "units": [
        "units", "units ordered", "quantity", "qty", "units sold",
        "quantity sold", "items sold", "number sold", "sold", "order quantity",
    ],
    "revenue": [
        "revenue", "ordered product sales", "sales", "total", "order value",
        "gross sales", "item total", "amount", "net sales", "total revenue",
        "sales amount",
    ],
    "sessions": [
        "sessions", "visits", "page views", "views", "traffic", "clicks",
        "sessions - total", "sessions total",
    ],
    "marketplace": [
        "marketplace", "channel", "sales channel", "platform", "store",
        "site", "source",
    ],
}

# Marketplace export signatures — if these headers are present, we can label the
# source format (handy for the UI and for picking defaults).
FORMAT_SIGNATURES: dict[str, list[str]] = {
    "amazon": ["ordered product sales", "units ordered", "sessions - total"],
    "etsy": ["order value", "variation", "shop name"],
    "ebay": ["custom label", "ebay item number", "sold for"],
    "shopify": ["lineitem sku", "lineitem quantity", "financial status"],
}


def _norm(h: str) -> str:
    return (h or "").strip().lower()


def detect_format(headers: list[str]) -> str | None:
    """Best-guess the export format from its headers, or None if unknown."""
    hset = {_norm(h) for h in headers}
    best, best_hits = None, 0
    for fmt, sig in FORMAT_SIGNATURES.items():
        hits = sum(1 for s in sig if s in hset)
        if hits > best_hits:
            best, best_hits = fmt, hits
    return best if best_hits > 0 else None


def suggest_mapping(headers: list[str]) -> dict[str, str | None]:
    """
    Map each canonical field to the best-matching header in `headers`.
    Returns {field: header_or_None}. Matching is exact-alias first, then
    substring, so 'Units Ordered - B2B' still maps to units.
    """
    norm_to_original = {_norm(h): h for h in headers}
    norm_headers = list(norm_to_original.keys())
    mapping: dict[str, str | None] = {}

    for field, aliases in FIELD_ALIASES.items():
        chosen: str | None = None
        # 1) exact alias match
        for alias in aliases:
            if alias in norm_to_original:
                chosen = norm_to_original[alias]
                break
        # 2) substring match (header contains an alias, or vice versa)
        if chosen is None:
            for alias in aliases:
                for nh in norm_headers:
                    if alias in nh or nh in alias:
                        chosen = norm_to_original[nh]
                        break
                if chosen:
                    break
        mapping[field] = chosen

    return mapping


def mapping_confidence(mapping: dict[str, str | None]) -> dict:
    """Small summary the UI can show: which fields were detected."""
    detected = {k: v for k, v in mapping.items() if v}
    required = ["date", "sku", "units"]
    missing_required = [f for f in required if not mapping.get(f)]
    return {
        "detected": detected,
        "missing_required": missing_required,
        "ok": len(missing_required) == 0,
    }
