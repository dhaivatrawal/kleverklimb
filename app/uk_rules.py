"""
Feature 6 — UK Rules Engine.

DELIBERATELY simple: a lookup table, not an AI-generated judgment. The
AI's only job (if used at all) is to phrase the matched entry clearly —
never to decide what applies. This table is a PLACEHOLDER structure for
development purposes only. Every entry must be reviewed and approved by
a solicitor/compliance consultant before this is shown to real users.
"""

# category -> list of (flag_text, source_url) tuples
#
# SAMPLE DATA — 10-15 illustrative rows across common categories. Every entry
# is a placeholder for development and MUST be reviewed/replaced by a solicitor
# or compliance consultant before being shown to real users. Each row also has
# a review status via COMPLIANCE_REVIEW_STATUS below.
UK_RULES_TABLE = {
    "Electronics & Tech": [
        (
            "Electrical items sold in the UK typically require a UKCA mark "
            "and a Declaration of Conformity. Confirm these are in place "
            "before listing.",
            "https://www.gov.uk/guidance/using-the-ukca-marking",
        ),
        (
            "Products with batteries must comply with UK battery regulations "
            "and include correct disposal (WEEE) labelling.",
            "https://www.gov.uk/electricalwaste-producer-supplier-responsibilities",
        ),
        (
            "Mains-powered devices need a UK 3-pin plug meeting BS 1363 or an "
            "approved adapter.",
            "https://www.gov.uk/guidance/placing-manufactured-goods-on-the-market-in-great-britain",
        ),
    ],
    "Beauty & Health": [
        (
            "Cosmetic products sold in the UK must be registered on the "
            "Office for Product Safety and Standards' portal and carry "
            "required labelling (ingredients, warnings, responsible person).",
            "https://www.gov.uk/guidance/cosmetic-products-supplied-to-the-uk-market",
        ),
        (
            "A UK Responsible Person must be named and a Cosmetic Product "
            "Safety Report held before sale.",
            "https://www.gov.uk/guidance/cosmetic-products-supplied-to-the-uk-market",
        ),
        (
            "Ingredient lists must use INCI names and declare allergens.",
            "https://www.gov.uk/guidance/cosmetic-products-supplied-to-the-uk-market",
        ),
    ],
    "Toys & Games": [
        (
            "Toys sold in the UK must meet UK toy safety regulations and "
            "carry the UKCA (or CE, under current transitional rules) mark.",
            "https://www.gov.uk/guidance/toy-safety",
        ),
        (
            "Toys for children under 3 need small-parts choking-hazard "
            "warnings where applicable.",
            "https://www.gov.uk/guidance/toy-safety",
        ),
    ],
    "Apparel & Clothing": [
        (
            "Textile products must carry accurate fibre composition labelling "
            "under UK textile labelling rules.",
            "https://www.gov.uk/guidance/textile-products-labelling",
        ),
        (
            "Nightwear and children's clothing must meet UK flammability "
            "safety requirements.",
            "https://www.gov.uk/guidance/nightwear-safety-regulations",
        ),
    ],
    "Food & Drink": [
        (
            "Food products must show a UK/EU address for the food business "
            "operator, allergen information, and correct date marking.",
            "https://www.gov.uk/food-labelling-and-packaging",
        ),
        (
            "Nutrition declarations are required for most pre-packed foods.",
            "https://www.gov.uk/food-labelling-and-packaging",
        ),
    ],
    "Home & Kitchen": [
        (
            "Upholstered furniture must comply with UK fire-safety "
            "(Furniture and Furnishings Fire Safety) regulations and labelling.",
            "https://www.gov.uk/government/publications/furniture-and-furnishings-fire-safety-regulations-1988",
        ),
        (
            "Items contacting food must meet UK food-contact material rules.",
            "https://www.gov.uk/government/publications/food-contact-materials",
        ),
    ],
}

# Per-category review status, so the UI can show a clear "pending solicitor
# review" badge. Flip entries to "reviewed" once a solicitor signs off.
COMPLIANCE_REVIEW_STATUS = {cat: "pending_solicitor_review" for cat in UK_RULES_TABLE}

VAT_THRESHOLD_GBP = 90_000


def get_compliance_flags(category: str) -> list[str]:
    """
    Returns a list of plain-text advisory flags for a given category.
    Always informational, never a compliance guarantee — every returned
    string should be shown with a "this isn't tax/legal advice" disclaimer
    in the UI.
    """
    entries = UK_RULES_TABLE.get(category, [])
    return [f"{text} (see: {url})" for text, url in entries]


def check_vat_threshold(annual_sales_gbp: float) -> str | None:
    """
    DEPRECATED (Phase 1 §7). The single-threshold check has been replaced by the
    rule-library evaluator in `app.vat_rules.evaluate_vat`, which distinguishes
    UK-established sellers, overseas sellers with no UK establishment, and
    marketplace deemed-supplier situations — all as draft/pending-review rules.

    Kept as a thin wrapper for backward compatibility only. Prefer evaluate_vat.
    """
    from app import vat_rules

    result = vat_rules.evaluate_vat(
        establishment_status=vat_rules.UK_ESTABLISHED,
        annual_uk_sales_gbp=annual_sales_gbp,
    )
    for r in result["applicable"]:
        if r.get("approaching_threshold"):
            return (
                f"Your reported annual UK sales (£{annual_sales_gbp:,.0f}) are "
                "approaching the UK VAT registration threshold. This is not tax "
                "advice and is pending accountant/solicitor review — check with "
                "HMRC or your accountant."
            )
    return None
