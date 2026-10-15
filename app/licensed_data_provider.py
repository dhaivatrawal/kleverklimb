"""
Licensed competitor-data provider seam (Phase 1 §6).

CORRECTION captured here: Amazon's Selling Partner API returns the SELLER'S OWN
data only — it does NOT provide competitors' sales. Real competitor
sales/revenue/history estimates come from LICENSED third-party providers
(e.g. Keepa, Jungle Scout), each with their own terms.

This seam is DISABLED until a provider is licensed AND its terms permit display
inside a SaaS product. `enabled()` returns False until both a key and an
explicit licence acknowledgement are configured, so no competitor estimates are
ever surfaced from here in the default build.

Data-source taxonomy the app uses (explicit, no conflation):
  - own_sales           : the seller's OWN marketplace data (SP-API w/ consent, or CSV).
  - competitor_estimate : licensed provider estimates (this seam, OFF until licensed).
  - public_fetch        : real fields fetched from a public listing (page_fetcher).
"""
from __future__ import annotations

import os


class LicensedProviderNotEnabled(RuntimeError):
    pass


def licence_acknowledged() -> bool:
    """
    The provider's terms must explicitly permit displaying their data in a SaaS
    product. We require an explicit env acknowledgement so this can't be turned
    on accidentally without a compliance check.
    """
    return os.getenv("COMPETITOR_DATA_LICENCE_OK", "false").lower() in ("1", "true", "yes")


def enabled() -> bool:
    """True only when a provider key is set AND its licence has been acknowledged."""
    has_key = bool(os.getenv("COMPETITOR_DATA_API_KEY", ""))
    return has_key and licence_acknowledged()


def provider_name() -> str:
    return os.getenv("COMPETITOR_DATA_PROVIDER", "keepa")


def licence_note() -> str:
    return (
        "Competitor sales estimates require a licensed data provider (e.g. Keepa, "
        "Jungle Scout). Display in a SaaS product must be permitted by that "
        "provider's terms before this is enabled."
    )


def get_estimates(product_ref: dict) -> dict:  # pragma: no cover (later)
    """
    Fetch real licensed competitor estimates. Implement against the chosen
    provider once licensed. Kept isolated so nothing else changes when it goes
    live; the output replaces the sample estimates behind DEMO_MODE.
    """
    if not enabled():
        raise LicensedProviderNotEnabled(licence_note())
    raise NotImplementedError(
        "Licensed competitor-data provider integration not implemented yet."
    )
