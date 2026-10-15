"""
Feature 5 — Edit Tracker / Personalization Loop.

Logs what a user changes after each generation, then summarizes their
edit patterns into instructions fed back into future prompts — so the
AI's starting output drifts toward what that specific user actually
keeps, without them re-configuring anything.

No custom ML model needed: this is "log the diff, summarize the pattern,
feed it back into the next prompt" — deliberately simple and buildable
solo.
"""
from app.db import ListingEdit, Product, get_session
from app.ai_clients import ask, default_provider


def log_edit(product_id: int, field_name: str, original_text: str, edited_text: str):
    if original_text.strip() == edited_text.strip():
        return  # no real edit made, nothing to learn from

    session = get_session()
    edit = ListingEdit(
        product_id=product_id,
        field_name=field_name,
        original_text=original_text,
        edited_text=edited_text,
    )
    session.add(edit)
    session.commit()
    session.close()


def summarize_user_style(seller_id: int, provider: str | None = None) -> str:
    """
    Pulls all past edits for this seller's products and asks the AI to
    summarize the pattern in plain instructions that can be prepended to
    future generation prompts.

    Returns an empty string if there isn't enough history yet — early on,
    this feature has little effect, which is expected and worth stating
    plainly in the business plan (it improves with usage).
    """
    session = get_session()
    edits = (
        session.query(ListingEdit)
        .join(Product, ListingEdit.product_id == Product.id)
        .filter(Product.seller_id == seller_id)
        .all()
    )
    session.close()

    if len(edits) < 5:
        return ""  # not enough data yet to reliably summarize

    provider = provider or default_provider()

    edit_pairs = "\n\n".join(
        f"BEFORE: {e.original_text}\nAFTER: {e.edited_text}" for e in edits[-30:]
    )

    prompt = (
        "Here are examples of a user's edits to AI-generated e-commerce "
        "listing text (BEFORE = original AI output, AFTER = what the user "
        "changed it to):\n\n"
        f"{edit_pairs}\n\n"
        "Summarize, in 3-5 short instructions, the consistent pattern in "
        "how this user edits text (e.g. tone changes, length preferences, "
        "recurring additions or removals). Write it as direct instructions "
        "for a future writer, e.g. 'Keep sentences under 15 words.'"
    )

    try:
        return ask(provider, prompt)
    except Exception as exc:
        # Same philosophy as the other features: a missing key or a
        # transient network/API error shouldn't crash the caller. Degrade
        # to "no learned style yet" and surface the reason for debugging.
        return f"[ERROR summarizing style via {provider}: {exc}]"


def build_personalized_prefix(seller_id: int) -> str:
    """
    Convenience function: call this before generating new listing copy,
    and prepend its output to the generation prompt.
    """
    style_summary = summarize_user_style(seller_id)
    # Empty (not enough data) or an error string => no usable prefix.
    if not style_summary or style_summary.startswith("[ERROR"):
        return ""
    return f"Follow these style preferences learned from this user's past edits:\n{style_summary}\n\n"
