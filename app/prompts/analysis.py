"""Competitor analysis prompts: gaps/steps, strategy, market table (versioned)."""

GAPS_VERSION = "analysis_gaps_v1"
STRATEGY_VERSION = "analysis_strategy_v1"
MARKET_VERSION = "market_table_v1"
SUGGEST_VERSION = "competitor_suggest_v1"


def build_gaps(your_text: str, competitors: str) -> str:
    return (
        "Compare the seller's UK listing against the competitor listing(s). "
        "Identify concrete, specific gaps (attributes/claims competitors include "
        "that the seller doesn't) and give prioritised, actionable optimisation "
        "steps. Be specific, not generic.\n\n"
        f"SELLER LISTING:\n{your_text}\n\n{competitors}\n\n"
        'Return ONLY JSON: {"gaps": ["..."], "steps": ["..."], '
        '"uk_suggestions": ["..."]}'
    )


def build_strategy(ws, your_text: str, competitors: str) -> str:
    return (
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


def build_market_table(ws, product_desc: str) -> str:
    return (
        "List 8 keywords/attributes that strong, high-ranking UK listings in "
        "this category typically emphasise, with a one-line reason each. This "
        "is illustrative market knowledge, not live ranking data.\n\n"
        f"Category: {ws.category}\nProduct: {product_desc}\n\n"
        "Return ONLY JSON array: "
        '[{"keyword": "...", "why_it_works": "..."}]'
    )


def build_suggest(ws, product_desc: str) -> str:
    return (
        "For a UK e-commerce product, suggest likely competitors and the search "
        "phrases UK buyers commonly type to find products like it. Base this on "
        "general market knowledge (this is NOT live search data).\n\n"
        f"Category: {ws.category}\nBrand: {ws.brand_name}\n"
        f"Product: {product_desc}\n\n"
        'Return ONLY JSON: {"competitors": ["..."], "buyer_searches": ["..."]}'
    )
