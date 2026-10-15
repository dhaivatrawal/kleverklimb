"""
Best-effort public listing fetcher.

When a user pastes a competitor's listing URL, we do a SINGLE polite fetch of
that public page and extract what is genuinely visible: title, price, rating,
review count. This is real data (not AI-generated) for the fields we can parse.

Honest limitations, surfaced to the caller via the returned `status`:
  - Some sites (Amazon especially) block server-side requests and return a
    CAPTCHA/robot page. We detect that and report status="blocked" rather than
    inventing data.
  - Sales/revenue/history are never on the page and are NOT produced here.

This is user-initiated, one URL at a time, public data — the low-risk end of
data collection. It is not a mass scraper.
"""
from __future__ import annotations

import json
import re
from html import unescape
from urllib.parse import urlparse

import requests

_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/122.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "en-GB,en;q=0.9",
    "Accept-Encoding": "gzip, deflate",
    "Sec-Ch-Ua": '"Chromium";v="122", "Not(A:Brand";v="24", "Google Chrome";v="122"',
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "none",
    "Upgrade-Insecure-Requests": "1",
}

# Strong signals that the WHOLE page is a bot-check/challenge (not just a
# passing mention of the word "captcha" somewhere in a real page's scripts).
# We look for these as challenge-page <title>s or on short interstitial pages.
_CHALLENGE_TITLES = (
    "just a moment",
    "attention required",
    "robot check",
    "are you a human",
    "access denied",
    "security check",
    "verify you are human",
    "checking your browser",
    "pardon our interruption",   # Imperva/Incapsula bot-wall
    "one moment please",
    "request unsuccessful",
)

# Anti-bot vendor fingerprints. If a short page contains these, it's a
# challenge/interstitial, not the real listing — regardless of HTTP 200.
_BOT_VENDOR_MARKERS = (
    "pardon our interruption",
    "_incapsula_",
    "incapsula incident",
    "distil_r_",
    "distilnetworks",
    "px-captcha",
    "perimeterx",
    "/_imperva_",
)


def _clean(text: str | None) -> str | None:
    if not text:
        return None
    return unescape(re.sub(r"\s+", " ", text)).strip() or None


def _first(patterns: list[str], html: str) -> str | None:
    for p in patterns:
        m = re.search(p, html, flags=re.IGNORECASE | re.DOTALL)
        if m:
            val = _clean(m.group(1))
            if val:
                return val
    return None


def _parse_jsonld(html: str) -> dict:
    """Pull Product schema from JSON-LD blocks if present (most reliable)."""
    out: dict = {}
    for m in re.finditer(
        r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
        html,
        flags=re.IGNORECASE | re.DOTALL,
    ):
        try:
            data = json.loads(m.group(1).strip())
        except Exception:
            continue
        items = data if isinstance(data, list) else [data]
        # Handle @graph wrappers too.
        for it in list(items):
            if isinstance(it, dict) and "@graph" in it:
                items.extend(it["@graph"])
        for it in items:
            if not isinstance(it, dict):
                continue
            t = it.get("@type")
            if t == "Product" or (isinstance(t, list) and "Product" in t):
                out["name"] = out.get("name") or _clean(str(it.get("name") or ""))
                offers = it.get("offers")
                if isinstance(offers, list):
                    offers = offers[0] if offers else {}
                if isinstance(offers, dict):
                    price = offers.get("price") or offers.get("lowPrice")
                    cur = offers.get("priceCurrency") or ""
                    if price:
                        out["price"] = f"{cur} {price}".strip()
                rating = it.get("aggregateRating")
                if isinstance(rating, dict):
                    if rating.get("ratingValue"):
                        out["rating"] = str(rating["ratingValue"])
                    if rating.get("reviewCount") or rating.get("ratingCount"):
                        out["review_count"] = str(
                            rating.get("reviewCount") or rating.get("ratingCount")
                        )

    # Regex fallback: some stores emit JSON-LD that fails strict json.loads
    # (trailing commas, multiple objects, HTML entities). Scan the raw HTML for
    # an aggregateRating block so we still capture real rating/reviews.
    if not out.get("rating"):
        rv = re.search(r'"ratingValue"\s*:\s*"?([0-9.]+)"?', html)
        rc = re.search(r'"(?:reviewCount|ratingCount)"\s*:\s*"?([0-9,]+)"?', html)
        # Only trust these if an aggregateRating context is present nearby.
        if rv and "aggregateRating" in html:
            out["rating"] = rv.group(1)
            if rc:
                out["review_count"] = rc.group(1).replace(",", "")
    return out


def _try_shopify(url: str, parsed, site: str, timeout: int) -> dict | None:
    """
    Shopify stores expose a clean /products/{handle}.js endpoint with structured
    product + variant data. This is far more reliable than HTML regex. Returns a
    result dict if it worked, else None to fall back to generic HTML parsing.
    """
    from urllib.parse import parse_qs

    m = re.search(r"/products/([^/?#]+)", parsed.path)
    if not m:
        return None
    handle = m.group(1)
    js_url = f"{parsed.scheme}://{parsed.netloc}/products/{handle}.js"
    try:
        resp = requests.get(js_url, headers=_HEADERS, timeout=timeout)
        data = resp.json()
    except Exception:
        return None
    if not isinstance(data, dict) or "price" not in data:
        return None

    # Pick the variant referenced in the URL if present, else the product default.
    variant_id = None
    q = parse_qs(parsed.query)
    if q.get("variant"):
        try:
            variant_id = int(q["variant"][0])
        except Exception:
            variant_id = None

    # Build the full variant list with per-unit price where a pack size is
    # detectable (e.g. "24-pack" -> divide by 24). This lets the UI compare
    # per-pack AND per-unit pricing, which matters for multi-pack products.
    variants = []
    selected_price = data.get("price")
    selected_title = None
    for v in data.get("variants", []):
        vp = v.get("price")
        vtitle = v.get("title") or ""
        if not isinstance(vp, (int, float)):
            continue
        pack = _pack_size(vtitle) or _pack_size(data.get("title") or "")
        per_unit = (vp / pack) if pack else None

        # Subscription price, if the variant offers a selling plan.
        sub_pennies = None
        allocs = v.get("selling_plan_allocations") or []
        if allocs and isinstance(allocs, list):
            sub_pennies = allocs[0].get("per_delivery_price") or allocs[0].get("price")
        sub_per_unit = (sub_pennies / pack) if (sub_pennies and pack) else None

        row = {
            "title": vtitle,
            "price": f"£{vp / 100:.2f}",
            "pack_size": pack,
            "per_unit": f"£{per_unit / 100:.2f}" if per_unit else None,
            "per_unit_value": (per_unit / 100) if per_unit else None,
            "subscribe_price": f"£{sub_pennies / 100:.2f}" if sub_pennies else None,
            "subscribe_per_unit": f"£{sub_per_unit / 100:.2f}" if sub_per_unit else None,
            "available": v.get("available", True),
        }
        variants.append(row)
        if variant_id and v.get("id") == variant_id:
            selected_price = vp
            selected_title = vtitle

    name = data.get("title")
    if selected_title and selected_title.lower() != "default title":
        name = f"{name} ({selected_title})"

    price = None
    if isinstance(selected_price, (int, float)):
        price = f"£{selected_price / 100:.2f}"

    # Per-unit price for the selected variant (headline for comparison).
    sel_pack = _pack_size(selected_title or "") or _pack_size(data.get("title") or "")
    per_unit = None
    if isinstance(selected_price, (int, float)) and sel_pack:
        per_unit = f"£{selected_price / sel_pack / 100:.2f}"

    # The .js endpoint has no reviews. Fetch the HTML product page and parse
    # JSON-LD aggregateRating — the standard, free source many stores publish
    # (e.g. Allbirds: 4.6 / 801). Absent on stores that hide reviews in JS widgets.
    rating = review_count = None
    try:
        page_html = requests.get(url, headers=_HEADERS, timeout=timeout).text
        ld = _parse_jsonld(page_html)
        rating = ld.get("rating")
        review_count = ld.get("review_count")
    except Exception:
        pass

    # Try to discover a Trustpilot handle from the store homepage (real link,
    # even though Trustpilot itself blocks scraping the numbers for free).
    tp = _find_trustpilot(parsed)

    return {
        "status": "ok",
        "source": "live",
        "site": site,
        "url": url,
        "name": _clean(name),
        "price": price,
        "per_unit": per_unit,
        "pack_size": sel_pack,
        "variants": variants,
        "rating": rating,
        "review_count": review_count,
        "trustpilot_handle": tp,
        "trustpilot_url": f"https://uk.trustpilot.com/review/{tp}" if tp else None,
        "message": None,
    }


def _find_trustpilot(parsed) -> str | None:
    """Look on the store homepage for a Trustpilot business handle."""
    try:
        home = f"{parsed.scheme}://{parsed.netloc}"
        html = requests.get(home, headers=_HEADERS, timeout=12).text
        m = re.search(r"trustpilot\.com/review/([a-zA-Z0-9._-]+)", html)
        return m.group(1) if m else None
    except Exception:
        return None


def _pack_size(title: str) -> int | None:
    """Extract a pack/unit count from a variant/product title, e.g.
    '24-pack' -> 24, 'Case of 12' -> 12, 'Pack of 6' -> 6, '3 x 330ml' -> 3."""
    if not title:
        return None
    for pat in (
        r"(\d+)\s*[- ]?\s*pack",
        r"pack\s*of\s*(\d+)",
        r"case\s*of\s*(\d+)",
        r"(\d+)\s*x\b",
        r"\bx\s*(\d+)\b",
    ):
        m = re.search(pat, title, flags=re.IGNORECASE)
        if m:
            n = int(m.group(1))
            if 1 < n <= 500:
                return n
    return None


def fetch_listing(url: str, timeout: int = 15) -> dict:
    """
    Fetch a public listing page and extract real fields.

    Returns:
      {
        "status": "ok" | "blocked" | "error",
        "source": "live",
        "url", "site",
        "name", "price", "rating", "review_count",  # any it could parse
        "message": human-readable note when not ok
      }
    """
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return {"status": "error", "message": "That doesn't look like a valid URL."}

    site = parsed.netloc.replace("www.", "")

    # Fast path: Shopify product pages expose clean structured JSON. Try it first
    # (accurate price + correct variant); fall back to HTML parsing if not Shopify.
    if "/products/" in parsed.path:
        shopify = _try_shopify(url, parsed, site, timeout)
        if shopify:
            return shopify

    try:
        resp = requests.get(
            url, headers=_HEADERS, timeout=timeout, allow_redirects=True
        )
    except Exception as exc:  # noqa: BLE001
        return {"status": "error", "site": site, "url": url, "message": str(exc)}

    if resp.status_code in (403, 503) or resp.status_code == 429:
        return {
            "status": "blocked",
            "site": site,
            "url": url,
            "message": f"{site} blocked the request ({resp.status_code}). This site "
            "prevents automated fetches — try a different competitor or add details manually.",
        }

    html = resp.text or ""
    low = html.lower()

    # Detect a genuine challenge page WITHOUT false-positiving on real pages that
    # merely reference "captcha" in a script. A challenge page is characterised by
    # a challenge-style <title> and/or being very short (interstitials are tiny).
    title_match = re.search(r"<title[^>]*>([^<]*)</title>", html, flags=re.IGNORECASE)
    title_txt = (title_match.group(1) if title_match else "").lower()
    is_challenge_title = any(t in title_txt for t in _CHALLENGE_TITLES)
    # Anti-bot vendor fingerprint on a smallish page = challenge/interstitial.
    has_vendor_marker = len(html) < 15000 and any(m in low for m in _BOT_VENDOR_MARKERS)
    is_short_interstitial = len(html) < 6000 and (
        "captcha" in low or "cf-challenge" in low or "cf_chl" in low
    )
    if is_challenge_title or has_vendor_marker or is_short_interstitial:
        return {
            "status": "blocked",
            "site": site,
            "url": url,
            "message": f"{site} returned a bot-check page instead of the listing. "
            "This site prevents automated fetches.",
        }

    # 1) JSON-LD (best), 2) meta tags, 3) visible HTML fallbacks.
    result = _parse_jsonld(html)

    name = result.get("name") or _first(
        [
            r'<meta[^>]+property=["\']og:title["\'][^>]+content=["\']([^"\']+)["\']',
            r'<meta[^>]+name=["\']twitter:title["\'][^>]+content=["\']([^"\']+)["\']',
            r'id=["\']productTitle["\'][^>]*>([^<]+)<',
            r"<h1[^>]*>\s*(.*?)\s*</h1>",
            r"<title[^>]*>([^<]+)</title>",
        ],
        html,
    )
    # If the name still has inner tags (e.g. <h1><a>Title</a></h1>), strip them.
    if name:
        name = _clean(re.sub(r"<[^>]+>", " ", name))
    # Price: trust structured/meta sources first; only then a currency regex,
    # and prefer values that appear near price-related markup to avoid grabbing
    # unrelated numbers (shipping thresholds, etc.).
    price = result.get("price") or _first(
        [
            r'<meta[^>]+property=["\']product:price:amount["\'][^>]+content=["\']([^"\']+)["\']',
            r'<meta[^>]+property=["\']og:price:amount["\'][^>]+content=["\']([^"\']+)["\']',
            r'itemprop=["\']price["\'][^>]*content=["\']([^"\']+)["\']',
            r'class=["\'][^"\']*price[^"\']*["\'][^>]*>\s*(£[\d,.]+|\$[\d,.]+|€[\d,.]+)',
            r'data-product-price[^>]*>\s*(£[\d,.]+|\$[\d,.]+|€[\d,.]+)',
        ],
        html,
    )
    rating = result.get("rating") or _first(
        [r"([0-5]\.\d)\s*out of\s*5", r'["\']ratingValue["\']\s*:\s*["\']?([0-5]\.\d)'],
        html,
    )
    reviews = result.get("review_count") or _first(
        [r"([\d,]+)\s*(?:global\s+)?ratings?", r"([\d,]+)\s*reviews?"],
        html,
    )

    got_anything = any([name, price, rating, reviews])
    return {
        "status": "ok" if got_anything else "error",
        "source": "live",
        "site": site,
        "url": url,
        "name": name,
        "price": price,
        "rating": rating,
        "review_count": reviews,
        "message": None if got_anything else (
            "Fetched the page but couldn't find product details in it."
        ),
    }
