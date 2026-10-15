"""
Seed the engine with enough realistic data that EVERY feature returns
non-empty output — so you can eyeball whether the MVP actually works.

What this does:
  - Creates several sellers in a category that exists in the UK rules table
    ("Electronics & Tech"), so compliance flags are non-empty.
  - Creates products whose listings do / don't mention "warranty", and
    stores visibility checks such that "warranty" listings get mentioned
    more often — this gives get_category_insights (needs 20+ rows) a real
    pattern to surface.
  - Logs 6 edits for one seller so the edit-style summary (needs 5+) fires
    and actually calls Gemini.
  - Runs a live Gemini visibility check + gap diagnostic so you see real
    AI output too.

Run:  venv/bin/python seed_demo.py
"""
from datetime import datetime, timedelta

from app.db import (
    init_db,
    get_session,
    Seller,
    Product,
    VisibilityCheck,
    ListingEdit,
)
from app.visibility_engine import run_visibility_check, check_mention
from app.gap_diagnostic import run_gap_diagnostic
from app.edit_tracker import log_edit, summarize_user_style
from app.uk_rules import get_compliance_flags, check_vat_threshold
from app.trend_aggregator import get_visibility_trend, get_category_insights

CATEGORY = "Electronics & Tech"  # exists in UK_RULES_TABLE


def seed_visibility_data(session) -> tuple[int, int]:
    """
    Create sellers/products and a spread of visibility checks over several
    weeks. Products whose listing mentions 'warranty' are recorded as
    mentioned more often, so the category-insight correlation is real.

    Returns (focus_seller_id, focus_product_id) to reuse for the live demo.
    """
    focus_seller_id = None
    focus_product_id = None

    # 6 products with a warranty mention, 6 without = 12 products.
    specs = [
        ("Aurora Audio", "Wireless Earbuds Pro", "Noise-cancelling earbuds with a 2-year warranty and USB-C.", True),
        ("Aurora Audio", "Bluetooth Speaker Mini", "Compact speaker, 12h battery, includes warranty card.", True),
        ("Voltify", "Fast Charger 65W", "GaN fast charger, 65W, backed by a manufacturer warranty.", True),
        ("Voltify", "Power Bank 20000mAh", "High-capacity power bank with warranty and pass-through charging.", True),
        ("NimbusTech", "Smart Plug", "Wi-Fi smart plug, energy monitoring, 2-year warranty included.", True),
        ("NimbusTech", "LED Desk Lamp", "Dimmable desk lamp with warranty and adjustable colour temperature.", True),
        ("Aurora Audio", "Wired Earphones", "Simple wired earphones with a clear mic.", False),
        ("Voltify", "USB-C Cable 1m", "Durable braided USB-C cable, 1 metre.", False),
        ("Voltify", "Wall Adapter 20W", "Compact 20W wall adapter for phones.", False),
        ("NimbusTech", "HDMI Cable 2m", "High-speed HDMI cable, 2 metres, 4K support.", False),
        ("NimbusTech", "Phone Stand", "Aluminium phone stand, adjustable angle.", False),
        ("Aurora Audio", "Screen Cleaner Kit", "Microfibre cloth and spray for screens.", False),
    ]

    # Reuse a small set of seller rows keyed by brand name.
    sellers: dict[str, Seller] = {}
    base_time = datetime.utcnow() - timedelta(weeks=3)

    for i, (brand, product_name, listing, has_warranty) in enumerate(specs):
        seller = sellers.get(brand)
        if seller is None:
            seller = Seller(brand_name=brand, category=CATEGORY)
            session.add(seller)
            session.flush()  # get seller.id without full commit
            sellers[brand] = seller

        product = Product(
            seller_id=seller.id,
            name=product_name,
            sku=f"SKU-{i:03d}",
            listing_text=listing,
        )
        session.add(product)
        session.flush()

        if focus_product_id is None:
            focus_seller_id = seller.id
            focus_product_id = product.id

        # Two checks per product across two different weeks (=> 24 rows total).
        for week_offset in (0, 1):
            # Warranty products mentioned most of the time; non-warranty rarely.
            mentioned = 1 if (has_warranty and week_offset == 0) else (1 if has_warranty else 0)
            checked_at = base_time + timedelta(weeks=week_offset, hours=i)
            session.add(
                VisibilityCheck(
                    product_id=product.id,
                    query_text="best value electronics accessories UK",
                    ai_model="gemini",
                    was_mentioned=mentioned,
                    mention_rank=(1 if mentioned else None),
                    raw_response="[seeded historical check]",
                    checked_at=checked_at,
                )
            )

    session.commit()
    return focus_seller_id, focus_product_id


def seed_edits(product_id: int):
    """Log 6 edits so summarize_user_style (needs 5+) fires and calls Gemini."""
    edit_pairs = [
        ("Great wireless earbuds for everyday use.", "Crisp wireless earbuds for your daily commute."),
        ("This speaker sounds good and is small.", "Compact speaker, surprisingly big sound."),
        ("A fast charger that charges fast.", "65W charging that tops you up in minutes."),
        ("Power bank with lots of capacity.", "20,000mAh — days of charge in your pocket."),
        ("Smart plug you can control with wifi.", "Control any device from your phone, anywhere."),
        ("A desk lamp that is bright.", "Warm, dimmable light that's easy on the eyes."),
    ]
    for i, (before, after) in enumerate(edit_pairs):
        log_edit(
            product_id=product_id,
            field_name=f"description_v{i}",
            original_text=before,
            edited_text=after,
        )


def main():
    init_db()
    session = get_session()
    focus_seller_id, focus_product_id = seed_visibility_data(session)
    session.close()

    seed_edits(focus_product_id)

    from app.ai_clients import default_provider
    live = default_provider()

    print(f"\n=== Visibility Check (LIVE {live} call) ===")
    result = run_visibility_check(
        product_id=focus_product_id,
        brand_name="Aurora Audio",
        product_name="Wireless Earbuds Pro",
        query="best noise cancelling wireless earbuds UK",
        providers=[live],
    )
    print(result)

    print(f"\n=== Gap Diagnostic (LIVE {live} call) ===")
    diagnosis = run_gap_diagnostic(
        product_id=focus_product_id,
        seller_listing="Wireless earbuds with good sound.",
        competitor_listing=(
            "Active noise-cancelling wireless earbuds, 30h battery, "
            "IPX4 sweat resistance, USB-C fast charge, 2-year warranty."
        ),
    )
    print(diagnosis)

    print(f"\n=== Edit Tracker (LIVE {live} call — summarizes 6 seeded edits) ===")
    style_summary = summarize_user_style(focus_seller_id)
    print(style_summary if style_summary else "(empty — fewer than 5 edits logged)")

    print("\n=== UK Compliance Flags ===")
    for flag in get_compliance_flags(CATEGORY):
        print("-", flag)
    print(check_vat_threshold(88_000))

    print("\n=== Visibility Trend (should show non-zero mentions) ===")
    print(get_visibility_trend(focus_product_id))

    print("\n=== Category Insights (needs 20+ data points) ===")
    insights = get_category_insights(CATEGORY)
    if insights:
        for ins in insights:
            print("-", ins)
    else:
        print("(no insights surfaced)")


if __name__ == "__main__":
    main()
