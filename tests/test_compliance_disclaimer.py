"""
The exact seller-facing compliance disclaimer must appear on compliance rule
results and on the listing compliance note.
"""
from app.uk_rules import COMPLIANCE_DISCLAIMER
from app import listing_service

EXPECTED = (
    "Based on official UK government guidance. This is not legal advice. "
    "Check the requirements for your own products with your own solicitor."
)


def test_disclaimer_constant_is_exact():
    assert COMPLIANCE_DISCLAIMER == EXPECTED


def test_compliance_rules_endpoint_includes_disclaimer():
    from api.main import get_compliance_rules

    out = get_compliance_rules()
    assert out["disclaimer"] == EXPECTED


def test_listing_note_always_carries_disclaimer():
    # Empty / missing note still ends with the disclaimer.
    assert listing_service._with_disclaimer("") == EXPECTED
    assert listing_service._with_disclaimer(None) == EXPECTED
    # Existing note is preserved and the disclaimer appended once.
    note = listing_service._with_disclaimer("Carries small-parts warning.")
    assert note.startswith("Carries small-parts warning.")
    assert note.endswith(EXPECTED)
    # Idempotent — not appended twice.
    assert listing_service._with_disclaimer(note).count(EXPECTED) == 1
