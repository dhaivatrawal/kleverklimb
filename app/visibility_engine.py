"""
Feature 1 — Visibility Check.

Sends a buyer-style query to each AI provider, checks whether the
seller's brand/product name appears in the response, and stores the
result. This is intentionally simple: string matching, not ML — the
value is in doing it consistently and storing history, not in the
matching logic itself.
"""
from app.ai_clients import ask, configured_providers
from app.db import VisibilityCheck, get_session

# Providers we know how to call. At runtime we only actually query the ones
# whose API keys are set (see run_visibility_check), so having just a Gemini
# key configured is enough to get real results.
ALL_PROVIDERS = ["openai", "perplexity", "gemini"]


def build_prompt(query: str) -> str:
    return (
        f"A UK shopper is asking: \"{query}\". "
        "Recommend specific products or brands you'd suggest, as you "
        "normally would in a real answer."
    )


def check_mention(response_text: str, brand_name: str, product_name: str) -> tuple[bool, int | None]:
    """
    Very simple detection: does the brand or product name appear in the
    response? Returns (was_mentioned, approximate_rank).
    Rank is estimated by finding which numbered/listed position (if any)
    the mention falls in — a rough heuristic, refined later with real data.
    """
    text_lower = response_text.lower()
    brand_lower = brand_name.lower()
    product_lower = product_name.lower()

    mentioned = brand_lower in text_lower or product_lower in text_lower
    if not mentioned:
        return False, None

    # crude rank estimate: split into lines, find first line containing the mention
    lines = [l for l in response_text.split("\n") if l.strip()]
    for idx, line in enumerate(lines, start=1):
        if brand_lower in line.lower() or product_lower in line.lower():
            return True, idx
    return True, None


def run_visibility_check(product_id: int, brand_name: str, product_name: str, query: str, providers: list[str] | None = None):
    """
    Runs one query against the given providers (default: all configured ones),
    stores a VisibilityCheck row per provider, and returns a summary dict.
    """
    session = get_session()
    results = {}

    prompt = build_prompt(query)

    # Only query providers that actually have a key configured. This keeps the
    # check meaningful (no noisy [ERROR ...] rows for providers you're not using).
    if providers is None:
        providers = configured_providers() or ALL_PROVIDERS

    for provider in providers:
        try:
            response_text = ask(provider, prompt)
        except Exception as exc:
            # In production: log this properly. For the demo, record the failure
            # so a missing/invalid API key doesn't crash the whole check.
            response_text = f"[ERROR calling {provider}: {exc}]"
            mentioned, rank = False, None
        else:
            mentioned, rank = check_mention(response_text, brand_name, product_name)

        check = VisibilityCheck(
            product_id=product_id,
            query_text=query,
            ai_model=provider,
            was_mentioned=int(mentioned),
            mention_rank=rank,
            raw_response=response_text,
        )
        session.add(check)
        results[provider] = {"mentioned": mentioned, "rank": rank}

    session.commit()
    session.close()
    return results
