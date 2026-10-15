"""
Feature 2 — Gap Diagnostic.

Compares the seller's listing text against a competitor's (user-pasted,
never scraped — see README on why) and asks the AI to explain, in a
structured way, what the competitor's listing has that the seller's
doesn't.
"""
from app.ai_clients import ask, default_provider
from app.db import GapDiagnostic, get_session


def build_comparison_prompt(seller_listing: str, competitor_listing: str) -> str:
    return (
        "Compare these two e-commerce product listings.\n\n"
        f"LISTING A (seller's own):\n{seller_listing}\n\n"
        f"LISTING B (a competitor that got recommended instead):\n{competitor_listing}\n\n"
        "In a short bullet list, identify specific concrete details or "
        "attributes present in Listing B that are missing from Listing A, "
        "that could plausibly explain why B was recommended. Be specific "
        "(e.g. 'mentions material composition', 'includes care instructions'), "
        "not generic ('better written')."
    )


def run_gap_diagnostic(product_id: int, seller_listing: str, competitor_listing: str, provider: str | None = None) -> str:
    provider = provider or default_provider()
    prompt = build_comparison_prompt(seller_listing, competitor_listing)
    try:
        diagnosis = ask(provider, prompt)
    except Exception as exc:
        # Keeps the pipeline runnable end-to-end even without a valid API
        # key configured yet (e.g. for local testing of the plumbing).
        diagnosis = f"[ERROR calling {provider}: {exc}]"

    session = get_session()
    record = GapDiagnostic(
        product_id=product_id,
        competitor_listing_text=competitor_listing,
        diagnosis=diagnosis,
    )
    session.add(record)
    session.commit()
    session.close()

    return diagnosis
