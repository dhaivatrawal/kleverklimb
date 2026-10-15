"""Competitor discovery + profile prompts (versioned)."""

DISCOVER_VERSION = "competitor_discover_v1"
PROFILE_VERSION = "competitor_profile_v3"


def build_discover(ws, count: int, avoid: str = "") -> str:
    return (
        "You are a UK e-commerce market analyst. From general market knowledge "
        "(this is NOT live search data), list likely competitors for this seller. "
        f"Suggest {count}. For each, name the SPECIFIC competing PRODUCT (an actual "
        "product/model that competes head-to-head), not just the brand. The "
        "'product' field must be a concrete product name, not a category.\n\n"
        f"Brand: {ws.brand_name}\nCategory: {ws.category}\nPlatform: {ws.platform}\n"
        f"Target audience: {ws.target_audience}\nKeywords: {ws.keywords}\n"
        f"USP: {ws.usp or 'not stated'}\n\n"
        f"{avoid}"
        "Return ONLY a JSON array: "
        '[{"name":"brand","product":"specific product/model name",'
        '"marketplace":"...","why_competes":"why this exact product competes",'
        '"est_price_band":"£X–£Y"}]'
    )


def build_discover_from_listing(ws, listing_ctx: dict, count: int, avoid: str = "") -> str:
    """More specific discovery prompt using the actual listing's product details."""
    return (
        "You are a UK e-commerce market analyst. Based on the SPECIFIC product listing "
        "below, identify the most relevant competing products a UK shopper would "
        f"compare against. Suggest {count} competitors. For each, name the SPECIFIC "
        "competing PRODUCT (a real product/model), not just a brand.\n\n"
        f"SELLER BRAND: {ws.brand_name}\n"
        f"PRODUCT NAME: {listing_ctx.get('product_name') or 'not specified'}\n"
        f"LISTING TITLE: {listing_ctx.get('title') or 'not specified'}\n"
        f"MARKETPLACE: {listing_ctx.get('marketplace')}\n"
        f"CATEGORY: {ws.category}\n"
        f"KEY SEARCH TERMS: {listing_ctx.get('keywords') or 'not specified'}\n"
        f"PRODUCT DESCRIPTION SNIPPET: {listing_ctx.get('description_snippet') or 'not specified'}\n\n"
        f"{avoid}"
        "Return ONLY a JSON array: "
        '[{"name":"brand","product":"specific product/model name",'
        '"marketplace":"...","why_competes":"why this exact product competes head-to-head",'
        '"est_price_band":"£X–£Y"}]'
    )


def build_profile(name, product, category, calendar_hint: str) -> str:
    return (
        "Produce an ESTIMATED competitor intelligence profile for ONE SPECIFIC "
        "PRODUCT sold by a UK e-commerce competitor (not the brand as a whole — "
        "focus on this exact product). These are MODELLED ESTIMATES from general "
        "market knowledge, not real reported figures. Give plausible values.\n\n"
        f"Competitor brand: {name}\nSpecific product: {product}\nCategory: {category}\n\n"
        "The trend covers the last 12 weeks with these real dates:\n"
        f"{calendar_hint}\n\n"
        "For any week where sales likely spiked, give a concrete, plausible "
        "REASON tied to that date (e.g. UK seasonal demand, Black Friday/Cyber "
        "Monday, Christmas gifting, Boxing Day sales, a bank holiday, "
        "back-to-school, a weather event, or a likely promotion). Reasons must "
        "make sense for the product and the calendar date.\n\n"
        "Return ONLY JSON:\n"
        "{\n"
        '  "est_price_band": "£X–£Y",\n'
        '  "est_rating": 4.3,\n'
        '  "est_review_count": 1200,\n'
        '  "est_monthly_units": 850,\n'
        '  "est_monthly_revenue_gbp": 14000,\n'
        '  "trend": [ {"week_units": 120}, ... exactly 12 objects in date order ],\n'
        '  "surges": [ {"week_index": 5, "reason": "why it likely spiked on that date"} ],\n'
        '  "sentiment": {"positive": 0.7, "neutral": 0.2, "negative": 0.1},\n'
        '  "sentiment_themes": {"loved": ["..."], "complaints": ["..."]},\n'
        '  "stock_signal": "in_stock | low_stock | frequently_out",\n'
        '  "assortment_note": "one line on how this product fits their range"\n'
        "}"
    )
