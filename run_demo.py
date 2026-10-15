"""
Run this to see the whole engine work end-to-end on sample data.
Needs real API keys in .env to actually call the AI providers — without
them, visibility_engine will store [ERROR ...] responses, which is fine
for testing the plumbing before you have keys.
"""
from app.db import init_db, get_session, Seller, Product
from app.visibility_engine import run_visibility_check
from app.gap_diagnostic import run_gap_diagnostic
from app.edit_tracker import log_edit, build_personalized_prefix
from app.uk_rules import get_compliance_flags, check_vat_threshold
from app.trend_aggregator import get_visibility_trend, get_category_insights


def main():
    init_db()
    session = get_session()

    # --- Set up a sample seller + product ---
    seller = Seller(brand_name="Trex", category="Apparel & Clothing")
    session.add(seller)
    session.commit()

    product = Product(
        seller_id=seller.id,
        name="Merino Wool Hiking Sock",
        sku="TRX-SOCK-001",
        listing_text="Warm wool hiking sock, great for winter walks.",
    )
    session.add(product)
    session.commit()
    product_id = product.id
    seller_id = seller.id
    session.close()

    # --- Feature 1: Visibility check ---
    print("\n=== Visibility Check ===")
    result = run_visibility_check(
        product_id=product_id,
        brand_name="Trex",
        product_name="Merino Wool Hiking Sock",
        query="best hiking socks for blisters",
    )
    print(result)

    # --- Feature 2: Gap diagnostic ---
    print("\n=== Gap Diagnostic ===")
    diagnosis = run_gap_diagnostic(
        product_id=product_id,
        seller_listing="Warm wool hiking sock, great for winter walks.",
        competitor_listing=(
            "80% merino wool hiking sock, blister-resistant seam, "
            "machine washable, made in Portugal."
        ),
    )
    print(diagnosis)

    # --- Feature 5: Edit tracking ---
    print("\n=== Edit Tracker ===")
    log_edit(
        product_id=product_id,
        field_name="description",
        original_text="Warm wool hiking sock, great for winter walks.",
        edited_text="Cosy merino wool hiking sock — perfect for chilly winter hikes.",
    )
    prefix = build_personalized_prefix(seller_id)
    print("Personalized prefix (empty until 5+ edits logged):", repr(prefix))

    # --- Feature 6: UK rules ---
    print("\n=== UK Compliance Flags ===")
    print(get_compliance_flags("Apparel & Clothing"))  # likely empty in this placeholder table
    print(check_vat_threshold(85_000))

    # --- Feature 3/4: Trends + insights ---
    print("\n=== Visibility Trend ===")
    print(get_visibility_trend(product_id))

    print("\n=== Category Insights (needs 20+ data points) ===")
    print(get_category_insights("Apparel & Clothing"))


if __name__ == "__main__":
    main()
