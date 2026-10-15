"""GEO / AI-visibility measurement prompts (versioned)."""

QUERIES_VERSION = "geo_queries_v1"
RECOMMEND_VERSION = "geo_recommend_v1"


def build_queries(listing_text: str, category: str, count: int = 6) -> str:
    """Ask the AI to generate varied, realistic UK buyer search queries."""
    return (
        "You are modelling how UK shoppers search for a product. From the listing "
        "below, write "
        f"{count} DIFFERENT realistic buyer search queries a UK shopper might type "
        "or ask an AI assistant. Cover a MIX of styles:\n"
        "- generic category search (e.g. 'best hiking socks UK')\n"
        "- problem-led (e.g. 'socks that stop blisters on long walks')\n"
        "- price/value-led (e.g. 'cheap merino socks under £10')\n"
        "- use-case/seasonal (e.g. 'warm socks for winter hiking')\n"
        "- feature-led (e.g. 'machine washable wool walking socks')\n"
        "Keep each query natural and short. Do NOT mention a specific brand.\n\n"
        f"CATEGORY: {category}\nLISTING:\n{listing_text}\n\n"
        'Return ONLY a JSON array of query strings: ["...", "..."]'
    )


def build_recommend(query: str, category: str) -> str:
    """Ask the AI what it would recommend for a buyer query (its real answer)."""
    return (
        "A UK shopper asks the question below. Recommend the specific products or "
        "brands you would actually suggest, as you normally would. List them in "
        "priority order (best first). Base this on your general knowledge.\n\n"
        f"CATEGORY: {category}\nSHOPPER QUESTION: \"{query}\"\n\n"
        'Return ONLY a JSON array of up to 10 items, each: '
        '{"name": "product or brand", "why": "one short reason"}'
    )
