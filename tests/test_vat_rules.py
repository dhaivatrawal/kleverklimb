"""Unit tests for the pure VAT rule evaluator (Phase 1 §7)."""
from app import vat_rules


def test_uk_established_returns_threshold_rule():
    r = vat_rules.evaluate_vat(establishment_status=vat_rules.UK_ESTABLISHED)
    ids = {a["rule_id"] for a in r["applicable"]}
    assert "vat_uk_established" in ids
    # overseas rule must NOT apply to a UK-established seller
    assert "vat_overseas_no_establishment" not in ids


def test_overseas_has_no_threshold_rule():
    r = vat_rules.evaluate_vat(
        establishment_status=vat_rules.OVERSEAS_NO_ESTABLISHMENT
    )
    ids = {a["rule_id"] for a in r["applicable"]}
    assert "vat_overseas_no_establishment" in ids
    assert "vat_uk_established" not in ids


def test_marketplace_deemed_supplier_applies_when_selling_via_marketplace():
    r = vat_rules.evaluate_vat(
        establishment_status=vat_rules.UK_ESTABLISHED, sells_via_marketplace=True
    )
    ids = {a["rule_id"] for a in r["applicable"]}
    assert "vat_marketplace_deemed_supplier" in ids


def test_all_entries_are_draft_and_disclaimed():
    r = vat_rules.evaluate_vat(establishment_status=vat_rules.UK_ESTABLISHED)
    assert r["all_draft"] is True
    assert all(a["review_status"] == "draft" for a in r["applicable"])
    assert "Not tax advice" in r["disclaimer"]


def test_approaching_threshold_flag():
    below = vat_rules.evaluate_vat(
        establishment_status=vat_rules.UK_ESTABLISHED, annual_uk_sales_gbp=10_000
    )
    near = vat_rules.evaluate_vat(
        establishment_status=vat_rules.UK_ESTABLISHED, annual_uk_sales_gbp=85_000
    )
    below_rule = next(a for a in below["applicable"] if a["rule_id"] == "vat_uk_established")
    near_rule = next(a for a in near["applicable"] if a["rule_id"] == "vat_uk_established")
    assert below_rule["approaching_threshold"] is False
    assert near_rule["approaching_threshold"] is True


def test_pure_deterministic():
    a = vat_rules.evaluate_vat(establishment_status=vat_rules.UK_ESTABLISHED)
    b = vat_rules.evaluate_vat(establishment_status=vat_rules.UK_ESTABLISHED)
    assert a == b
