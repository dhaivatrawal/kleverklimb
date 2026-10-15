"""
Marketplace publishing seam.

MVP reality: this is the FULL FLOW built end-to-end, but publishing is SIMULATED
(demo mode) — no live Amazon calls. When you're approved and ready, the real
Amazon Selling Partner API (SP-API) drops into `_publish_amazon_live()` and the
demo connection is replaced by a real OAuth (Login with Amazon) flow. No UI or
data-model changes needed — that's the point of the seam.

Legit + sanctioned: SP-API is Amazon's official way to create/update listings.
Nothing here scrapes or violates ToS.

IMPORTANT (Phase 1 §6 correction): Amazon's Selling Partner API operates on the
SELLER'S OWN account/data only (their listings, orders, their own sales/traffic
reports). It does NOT expose competitors' sales or data. Competitor estimates
come from a separate licensed-data provider seam (app/licensed_data_provider.py),
which is disabled until licensed. Do not conflate the two.
"""
from __future__ import annotations

import os
import random
import string

from app.db import (
    Listing,
    PublishConnection,
    PublishRecord,
    Workspace,
    get_session,
)

SUPPORTED = ("amazon",)  # eBay/Etsy/Shopify to follow

# Fields Amazon SP-API needs beyond the marketing copy. Used for validation so
# the flow surfaces exactly what's missing before a (real) publish.
REQUIRED_FIELDS = {
    "amazon": ["title", "product_type", "barcode", "price_gbp", "quantity"],
}


def live_enabled(marketplace: str) -> bool:
    """True only when real SP-API credentials are configured (later)."""
    if marketplace == "amazon":
        return bool(os.getenv("AMZ_SPAPI_REFRESH_TOKEN") and os.getenv("AMZ_SPAPI_CLIENT_ID"))
    return False


# --- Connection (demo OAuth now, real LWA later) ---------------------------

def connect(workspace_id: int, marketplace: str, account_label: str | None = None) -> dict:
    if marketplace not in SUPPORTED:
        raise ValueError(f"{marketplace} publishing isn't supported yet.")
    session = get_session()
    ws = session.get(Workspace, workspace_id)
    if ws is None:
        session.close()
        raise ValueError("Workspace not found")
    # Reuse an existing connection if present.
    conn = (
        session.query(PublishConnection)
        .filter(
            PublishConnection.workspace_id == workspace_id,
            PublishConnection.marketplace == marketplace,
        )
        .first()
    )
    demo = not live_enabled(marketplace)
    if conn is None:
        conn = PublishConnection(
            workspace_id=workspace_id,
            marketplace=marketplace,
            account_label=account_label or f"{marketplace.title()} (demo)",
            is_demo=1 if demo else 0,
        )
        session.add(conn)
    else:
        conn.account_label = account_label or conn.account_label
        conn.is_demo = 1 if demo else 0
    session.commit()
    out = _conn_dict(conn)
    session.close()
    return out


def connection_status(workspace_id: int, marketplace: str = "amazon") -> dict:
    session = get_session()
    conn = (
        session.query(PublishConnection)
        .filter(
            PublishConnection.workspace_id == workspace_id,
            PublishConnection.marketplace == marketplace,
        )
        .first()
    )
    out = {"connected": conn is not None, "marketplace": marketplace}
    if conn:
        out.update(_conn_dict(conn))
    session.close()
    return out


def disconnect(workspace_id: int, marketplace: str = "amazon") -> dict:
    session = get_session()
    session.query(PublishConnection).filter(
        PublishConnection.workspace_id == workspace_id,
        PublishConnection.marketplace == marketplace,
    ).delete(synchronize_session=False)
    session.commit()
    session.close()
    return {"connected": False, "marketplace": marketplace}


# --- Publish ---------------------------------------------------------------

def validate_listing(listing: Listing, marketplace: str) -> list[str]:
    """Return a list of missing required fields for this marketplace."""
    missing = []
    for f in REQUIRED_FIELDS.get(marketplace, []):
        val = getattr(listing, f, None)
        if val in (None, "", 0):
            missing.append(f)
    return missing


def publish(listing_id: int, marketplace: str = "amazon") -> dict:
    if marketplace not in SUPPORTED:
        raise ValueError(f"{marketplace} publishing isn't supported yet.")
    session = get_session()
    listing = session.get(Listing, listing_id)
    if listing is None:
        session.close()
        raise ValueError("Listing not found")
    workspace_id = listing.workspace_id

    conn = (
        session.query(PublishConnection)
        .filter(
            PublishConnection.workspace_id == workspace_id,
            PublishConnection.marketplace == marketplace,
        )
        .first()
    )
    if conn is None:
        session.close()
        return {
            "status": "not_connected",
            "message": f"Connect a {marketplace.title()} account first.",
        }

    missing = validate_listing(listing, marketplace)
    if missing:
        rec = _record(session, listing, marketplace, "needs_fields", None,
                      f"Missing required fields: {', '.join(missing)}", demo=True)
        session.commit()
        out = {"status": "needs_fields", "missing": missing, "record": rec}
        session.close()
        return out

    # Claim gating (A5): check for risk claims that are unsupported.
    session.close()
    from app import evidence_service
    blocking = evidence_service.blocking_claims(listing_id)
    if blocking:
        return {
            "status": "blocked_by_claims",
            "message": (
                f"{len(blocking)} claim(s) in your listing cannot be verified against "
                "your uploaded evidence. Please fix or remove them before publishing."
            ),
            "blocking": blocking,
        }

    # Re-open session for the publish record.
    session = get_session()
    listing = session.get(Listing, listing_id)

    # Real vs simulated publish.
    if live_enabled(marketplace):
        result = _publish_amazon_live(listing)  # pragma: no cover (later)
        demo = False
    else:
        result = _publish_amazon_demo(listing)
        demo = True

    rec = _record(
        session, listing, marketplace, result["status"],
        result.get("external_id"), result.get("detail"), demo=demo,
    )
    session.commit()
    out = {**result, "demo": demo, "record": rec}
    session.close()
    return out


def _publish_amazon_demo(listing: Listing) -> dict:
    """Simulate a successful SP-API submission with a realistic mock response."""
    mock_sku = listing.sku or ("KK-" + "".join(random.choices(string.ascii_uppercase + string.digits, k=6)))
    mock_asin = "B0" + "".join(random.choices(string.ascii_uppercase + string.digits, k=8))
    return {
        "status": "submitted",
        "external_id": mock_asin,
        "sku": mock_sku,
        "detail": (
            "DEMO publish — this simulates Amazon SP-API accepting the listing. "
            "No real listing was created. Connect a live seller account + SP-API "
            "credentials to publish for real."
        ),
    }


def _publish_amazon_live(listing: Listing) -> dict:  # pragma: no cover
    """
    Real Amazon SP-API publish. Implement when approved:
      1. Refresh LWA access token from stored refresh_token.
      2. Build the Listings Items payload (product_type + attributes + images
         + fulfilment/price/quantity + barcode).
      3. PUT /listings/2021-08-01/items/{sellerId}/{sku}
      4. Return status + the SKU/submission id.
    """
    raise NotImplementedError(
        "Live Amazon SP-API publishing not wired yet. Set AMZ_SPAPI_* env vars "
        "and implement this against the Listings Items API."
    )


def publish_history(listing_id: int) -> list[dict]:
    session = get_session()
    rows = (
        session.query(PublishRecord)
        .filter(PublishRecord.listing_id == listing_id)
        .order_by(PublishRecord.created_at.desc())
        .all()
    )
    out = [_record_dict(r) for r in rows]
    session.close()
    return out


# --- helpers ---------------------------------------------------------------

def _record(session, listing: Listing, marketplace: str, status: str,
            external_id: str | None, detail: str | None, demo: bool) -> dict:
    rec = PublishRecord(
        listing_id=listing.id,
        workspace_id=listing.workspace_id,
        marketplace=marketplace,
        status=status,
        external_id=external_id,
        detail=detail,
        is_demo=1 if demo else 0,
    )
    session.add(rec)
    session.flush()
    return _record_dict(rec)


def _record_dict(r: PublishRecord) -> dict:
    return {
        "id": r.id,
        "marketplace": r.marketplace,
        "status": r.status,
        "external_id": r.external_id,
        "detail": r.detail,
        "demo": bool(r.is_demo),
        "created_at": r.created_at.isoformat() if r.created_at else None,
    }


def _conn_dict(c: PublishConnection) -> dict:
    return {
        "id": c.id,
        "marketplace": c.marketplace,
        "account_label": c.account_label,
        "demo": bool(c.is_demo),
        "connected_at": c.connected_at.isoformat() if c.connected_at else None,
    }
