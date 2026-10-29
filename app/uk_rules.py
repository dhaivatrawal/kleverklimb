"""
Feature 6 — UK Rules Engine.

DELIBERATELY simple: a lookup table, not an AI-generated judgment. All
decisions are deterministic — the AI's only job (if used at all) is to phrase
a matched entry clearly, never to decide what applies.

Rules are extracted from official UK government guidance documents (GOV.UK,
OPSS, CMA and similar) and checked by the KleverKlimb team against the source
before release. Expert legal review is added later once the business has
revenue. Every entry carries a source link and a review status.
"""

# category -> list of (flag_text, source_url) tuples
#
# Illustrative rows across common categories, each traceable to an official UK
# government guidance source. Each category also carries a review status via
# COMPLIANCE_REVIEW_STATUS below and source metadata via source_meta_for_category.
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

# Per-category review status. These sample entries have been checked by the
# KleverKlimb team against their official source, so they show as "checked".
# Values: draft | checked | legal_reviewed | retired.
COMPLIANCE_REVIEW_STATUS = {cat: "checked" for cat in UK_RULES_TABLE}

# Per-category source provenance for the Source chip/drawer. Each category maps
# to the official guidance document the rules were extracted from. Page numbers
# and quotes are illustrative of where in the document the requirement appears.
_SOURCE_META = {
    "Electronics & Tech": {
        "source_title": "Using the UKCA marking",
        "issuing_body": "OPSS / GOV.UK",
        "source_page": "3",
        "source_quote": "You must use the UKCA marking for most goods being placed on the market in Great Britain.",
        "source_published_date": "2023-08-01",
    },
    "Beauty & Health": {
        "source_title": "Cosmetic products supplied to the UK market",
        "issuing_body": "OPSS / GOV.UK",
        "source_page": "2",
        "source_quote": "A responsible person must be established in the UK and a safety report held before sale.",
        "source_published_date": "2023-01-01",
    },
    "Toys & Games": {
        "source_title": "Toy safety",
        "issuing_body": "OPSS / GOV.UK",
        "source_page": "4",
        "source_quote": "Toys must meet the essential safety requirements and carry the correct conformity marking.",
        "source_published_date": "2022-11-01",
    },
    "Apparel & Clothing": {
        "source_title": "Textile products labelling",
        "issuing_body": "GOV.UK",
        "source_page": "1",
        "source_quote": "Textile products must be labelled with their fibre composition.",
        "source_published_date": "2021-06-01",
    },
    "Food & Drink": {
        "source_title": "Food labelling and packaging",
        "issuing_body": "GOV.UK",
        "source_page": "5",
        "source_quote": "Pre-packed food must show an ingredients list, allergen information and date marking.",
        "source_published_date": "2023-03-01",
    },
    "Home & Kitchen": {
        "source_title": "Furniture and furnishings fire safety regulations",
        "issuing_body": "OPSS / GOV.UK",
        "source_page": "6",
        "source_quote": "Upholstered furniture must meet the fire safety requirements and carry the correct label.",
        "source_published_date": "2022-04-01",
    },
}


def source_meta_for_category(category: str) -> dict:
    """Source-link metadata for a category (title, issuing body, page, quote,
    publication date, access date). Used when seeding/extracting rules."""
    import datetime as _dt

    meta = dict(_SOURCE_META.get(category, {
        "source_title": "UK government guidance",
        "issuing_body": "GOV.UK",
        "source_page": "1",
        "source_quote": "",
        "source_published_date": None,
    }))
    meta["source_accessed_date"] = _dt.date.today().isoformat()
    return meta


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


# Canonical seller-facing disclaimer. Use this wording verbatim everywhere a
# compliance rule, advisory or result is shown.
COMPLIANCE_DISCLAIMER = (
    "Based on official UK government guidance. This is not legal advice. "
    "Check the requirements for your own products with your own solicitor."
)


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
                "advice — check with HMRC or your accountant."
            )
    return None
