"""
Cross-marketplace outcome learning service (Part B).

Orchestrates: listing version snapshots → sales outcome recording → per-seller
attribution (pure) → pooled Bayes learning → personalised generation hints.

Only this module reads ListingVersion and calls attribution.py. The pure
functions in attribution.py and change_features.py never touch the DB.
"""
from __future__ import annotations

import statistics
from datetime import date, timedelta
from typing import Any

from app import attribution, change_features
from app.db import (
    Listing,
    ListingClaim,
    ListingOutcome,
    ListingVersion,
    Workspace,
    get_session,
)


# ---------------------------------------------------------------------------
# B1 — Snapshot
# ---------------------------------------------------------------------------

def snapshot_version(listing_id: int, trigger: str = "edit") -> dict | None:
    """
    Record a ListingVersion snapshot for the current listing content.
    Computes change_features by diffing against the previous version.
    Safe to call after every generate/refine/edit — idempotent if content
    hasn't changed.
    """
    import copy
    session = get_session()
    listing = session.get(Listing, listing_id)
    if listing is None:
        session.close()
        return None

    content = {
        "title": listing.title or "",
        "bullets": listing.bullets or [],
        "description": listing.description or "",
        "keyword_block": listing.keyword_block or "",
    }

    # Fetch previous version for diffing.
    prev = (
        session.query(ListingVersion)
        .filter(ListingVersion.listing_id == listing_id)
        .order_by(ListingVersion.version.desc())
        .first()
    )

    # Claim types for this version.
    version_num = listing.listing_version or 1
    current_claims = [
        c.claim_type for c in
        session.query(ListingClaim).filter(
            ListingClaim.listing_id == listing_id,
            ListingClaim.listing_version == version_num,
        ).all()
    ]

    if prev is None:
        features = []
        old_claims: list[str] = []
    else:
        old_content = prev.content or {}
        # Get claim types from the previous version snapshot's claim list.
        old_version_num = prev.version
        old_claims = [
            c.claim_type for c in
            session.query(ListingClaim).filter(
                ListingClaim.listing_id == listing_id,
                ListingClaim.listing_version == old_version_num,
            ).all()
        ]
        features = change_features.extract_features(old_content, content, old_claims, current_claims)

        # Skip snapshot if nothing changed.
        if not features and prev.content == content:
            session.close()
            return None

    new_version = (prev.version + 1) if prev else 1

    snap = ListingVersion(
        listing_id=listing_id,
        version=new_version,
        marketplace=listing.marketplace,
        trigger=trigger,
        content=copy.deepcopy(content),
        prompt_version=listing.prompt_version,
        change_features=features,
    )
    session.add(snap)
    session.commit()
    out = {
        "id": snap.id,
        "version": new_version,
        "trigger": trigger,
        "change_features": features,
    }
    session.close()
    return out


# ---------------------------------------------------------------------------
# B2 — Outcome recording (extended)
# ---------------------------------------------------------------------------

def record_outcome(
    listing_id: int,
    marketplace: str | None = None,
    period_start: date | None = None,
    period_end: date | None = None,
    units: int = 0,
    revenue: float | None = None,
    sessions: int | None = None,
    source: str = "manual",
    # Legacy fields for compatibility.
    units_sold: int | None = None,
    views: int | None = None,
    period_label: str | None = None,
) -> dict:
    session = get_session()
    listing = session.get(Listing, listing_id)
    if listing is None:
        session.close()
        raise ValueError(f"Listing {listing_id} not found")

    effective_units = units or units_sold or 0
    outcome = ListingOutcome(
        listing_id=listing_id,
        workspace_id=listing.workspace_id,
        marketplace=marketplace or listing.marketplace,
        period_start=period_start,
        period_end=period_end,
        units=effective_units,
        units_sold=effective_units,   # keep legacy column in sync
        revenue=revenue,
        sessions=sessions,
        views=views or 0,
        source=source,
        period_label=period_label,
    )
    session.add(outcome)
    session.commit()
    oid = outcome.id
    session.close()
    return {"id": oid, "listing_id": listing_id, "units": effective_units, "source": source}


# ---------------------------------------------------------------------------
# B3 — Per-seller attribution
# ---------------------------------------------------------------------------

def _outcomes_in_window(
    session,
    listing_id: int,
    start: date,
    end: date,
    marketplace: str | None = None,
    include_sample: bool = False,
) -> int:
    q = session.query(ListingOutcome).filter(
        ListingOutcome.listing_id == listing_id,
    )
    if not include_sample:
        q = q.filter(ListingOutcome.source != "sample")
    if marketplace:
        q = q.filter(ListingOutcome.marketplace == marketplace)
    rows = q.all()
    total = 0
    for r in rows:
        ps = r.period_start or r.recorded_at.date() if r.recorded_at else None
        pe = r.period_end or ps
        if ps and pe and ps <= end and pe >= start:
            total += r.units or r.units_sold or 0
    return total


def attribution_for_listing(
    listing_id: int,
    marketplace: str | None = None,
    window_days: int = 14,
    include_sample: bool = False,
) -> list[dict]:
    """
    Attribution for every version change with sales data for this listing.
    Returns list of dicts with version, change_features, attribution result.
    """
    session = get_session()
    versions = (
        session.query(ListingVersion)
        .filter(ListingVersion.listing_id == listing_id)
        .order_by(ListingVersion.version.asc())
        .all()
    )
    # Workspace-level trend factor (all listings, same period).
    listing = session.get(Listing, listing_id)
    workspace_id = listing.workspace_id if listing else None
    results = []

    for ver in versions:
        if not ver.change_features:
            continue
        change_date = ver.created_at.date() if ver.created_at else date.today()
        before_start = change_date - timedelta(days=window_days)
        after_end = change_date + timedelta(days=window_days)

        before = _outcomes_in_window(session, listing_id, before_start, change_date, marketplace, include_sample)
        after = _outcomes_in_window(session, listing_id, change_date, after_end, marketplace, include_sample)

        # Trend factor: overall workspace units before vs after across all listings.
        trend = _workspace_trend(session, workspace_id, before_start, change_date, change_date, after_end, listing_id, include_sample)

        attr = attribution.per_seller_effect(before, after, trend)
        results.append({
            "version": ver.version,
            "trigger": ver.trigger,
            "created_at": ver.created_at.isoformat() if ver.created_at else None,
            "marketplace": ver.marketplace,
            "change_features": ver.change_features,
            "before_units": attr.before_units,
            "after_units": attr.after_units,
            "own_effect": attr.own_effect,
            "sample_size": attr.sample_size,
            "confidence": attr.confidence,
            "normalised": attr.normalised,
        })

    session.close()
    return results


def _workspace_trend(session, workspace_id, before_start, before_end, after_start, after_end, exclude_listing_id, include_sample=False):
    """Simple trend factor: total units across other listings before vs after."""
    if workspace_id is None:
        return 1.0
    listings = session.query(Listing).filter(
        Listing.workspace_id == workspace_id,
        Listing.id != exclude_listing_id,
    ).all()
    before_total = sum(_outcomes_in_window(session, l.id, before_start, before_end, include_sample=include_sample) for l in listings)
    after_total = sum(_outcomes_in_window(session, l.id, after_start, after_end, include_sample=include_sample) for l in listings)
    if before_total < 5:
        return 1.0
    return after_total / before_total


# ---------------------------------------------------------------------------
# B4 — Pooled learning
# ---------------------------------------------------------------------------

def pooled_patterns(workspace_id: int, min_sellers: int = 5, include_sample: bool = False) -> list[dict]:
    """
    Aggregate per (category × marketplace × change_feature) across opted-in
    workspaces only. Applies the 5-seller threshold and Bayes shrinkage.
    Never exposes individual workspace data.
    """
    session = get_session()
    ws = session.get(Workspace, workspace_id)
    if ws is None:
        session.close()
        return []
    category = ws.category

    # All opted-in workspaces in the same category.
    opted_in = (
        session.query(Workspace)
        .filter(Workspace.category == category, Workspace.pooling_opt_in == 1)
        .all()
    )

    # Aggregate effects per (marketplace, feature).
    agg: dict[tuple[str, str], list[dict]] = {}
    for other_ws in opted_in:
        listings = session.query(Listing).filter(Listing.workspace_id == other_ws.id).all()
        for lst in listings:
            versions = (
                session.query(ListingVersion)
                .filter(ListingVersion.listing_id == lst.id)
                .all()
            )
            for ver in versions:
                if not ver.change_features or not ver.marketplace:
                    continue
                mp = ver.marketplace
                change_date = ver.created_at.date() if ver.created_at else date.today()
                before_units = _outcomes_in_window(session, lst.id, change_date - timedelta(days=14), change_date, mp, include_sample)
                after_units = _outcomes_in_window(session, lst.id, change_date, change_date + timedelta(days=14), mp, include_sample)
                attr = attribution.per_seller_effect(before_units, after_units)
                if attr.own_effect is None:
                    continue
                for feat in ver.change_features:
                    key = (mp, feat)
                    agg.setdefault(key, []).append({
                        "workspace_id": other_ws.id,
                        "effect": attr.own_effect,
                        "n": attr.sample_size,
                    })

    patterns = []
    for (mp, feat), effects_list in agg.items():
        cat_agg = attribution.aggregate_category_effect(effects_list, min_sellers=min_sellers)
        patterns.append({
            "marketplace": mp,
            "change_feature": feat,
            "source": "pooled",
            **cat_agg,
        })

    session.close()
    return patterns


def top_patterns_for_prompt(workspace_id: int, marketplace: str | None, n: int = 3) -> list[dict]:
    """
    Top n positive patterns for this seller's category+marketplace.
    Own history first; pooled second.
    Returns lightweight dicts for prompt injection.
    """
    session = get_session()
    ws = session.get(Workspace, workspace_id)
    if ws is None:
        session.close()
        return []

    listings = session.query(Listing).filter(Listing.workspace_id == workspace_id).all()
    session.close()

    own: dict[str, list[float]] = {}
    for lst in listings:
        for attr_row in attribution_for_listing(lst.id, marketplace):
            if attr_row["own_effect"] is None or attr_row["own_effect"] <= 0:
                continue
            for feat in attr_row["change_features"]:
                own.setdefault(feat, []).append(attr_row["own_effect"])

    own_patterns = [
        {
            "change_feature": feat,
            "effect": round(statistics.mean(effects), 4),
            "source": "own",
            "confidence": attribution.confidence_label(len(effects) * 20),  # approx
        }
        for feat, effects in own.items()
    ]

    pooled = [p for p in pooled_patterns(workspace_id, include_sample=True) if p.get("available") and p.get("mean_effect", 0) > 0]
    if marketplace:
        pooled = [p for p in pooled if p.get("marketplace") == marketplace]

    # Own first, then pooled, deduplicated by feature.
    seen = set()
    combined = []
    for p in sorted(own_patterns, key=lambda x: -x["effect"]):
        if p["change_feature"] not in seen:
            seen.add(p["change_feature"])
            combined.append(p)
    for p in sorted(pooled, key=lambda x: -(x.get("mean_effect") or 0)):
        if p["change_feature"] not in seen:
            seen.add(p["change_feature"])
            combined.append(p)

    return combined[:n]


def build_patterns_block(patterns: list[dict]) -> str:
    """Convert top patterns to a prompt-injectable text block."""
    if not patterns:
        return ""
    lines = []
    for p in patterns:
        feat = p["change_feature"].replace("_", " ").replace(":", ": ")
        effect = p.get("effect") or p.get("mean_effect") or 0
        sign = "+" if effect >= 0 else ""
        src = p.get("source", "")
        conf = p.get("confidence", "")
        lines.append(f"- {feat}: {sign}{effect*100:.0f}% effect ({src}, {conf} confidence)")
    return "\n".join(lines)


# Human-readable labels for change features shown to sellers.
FEATURE_LABELS: dict[str, str] = {
    "benefit_led_title":           "Lead your title with a clear benefit",
    "keyword_in_first_60_chars":   "Put your main keyword in the first 60 characters of your title",
    "size_guide_in_top_bullets":   "Add a size guide to your bullet points",
    "gift_messaging":              "Mention gifting occasions (birthday, Christmas, etc.)",
    "price_in_title":              "Include your price in the title",
    "title_length_band:medium":    "Aim for a medium-length title (60–120 characters)",
    "title_length_band:long":      "Aim for a longer title (120+ characters)",
    "title_length_band:short":     "Shorten your title to under 60 characters",
    "description_length_band:medium": "Write a fuller description (50–150 words)",
    "description_length_band:long":   "Write a detailed description (150+ words)",
    "bullet_count:5":              "Use 5 bullet points",
    "bullet_count:4":              "Use 4 bullet points",
}


def _feature_label(feature: str) -> str:
    """Return a seller-facing label for an internal change feature id."""
    return FEATURE_LABELS.get(feature, feature.replace("_", " ").replace(":", ": ").capitalize())

def whats_working(workspace_id: int) -> dict:
    """Full data for the What's Working page."""
    session = get_session()
    ws = session.get(Workspace, workspace_id)
    if ws is None:
        session.close()
        return {"error": "Workspace not found"}

    listings = session.query(Listing).filter(Listing.workspace_id == workspace_id).all()

    # Timeline: all version changes with attribution.
    timeline = []
    for lst in listings:
        for row in attribution_for_listing(lst.id):
            if row["change_features"]:
                timeline.append({
                    "listing_id": lst.id,
                    "product_name": lst.product_name,
                    **row,
                })
    timeline.sort(key=lambda x: x.get("created_at") or "", reverse=True)

    # Units by marketplace, last 30 days.
    cutoff = date.today() - timedelta(days=30)
    mp_units: dict[str, int] = {}
    for lst in listings:
        outcomes = (
            session.query(ListingOutcome)
            .filter(
                ListingOutcome.listing_id == lst.id,
                ListingOutcome.source != "sample",
            )
            .all()
        )
        for o in outcomes:
            if o.recorded_at and o.recorded_at.date() >= cutoff:
                mp = o.marketplace or lst.marketplace or "unknown"
                mp_units[mp] = mp_units.get(mp, 0) + (o.units or o.units_sold or 0)

    opted_in = bool(ws.pooling_opt_in)
    session.close()

    # --- Reciprocity gate (B4) ---
    # Cross-seller pooled insights are only revealed to sellers who are ALSO
    # contributing their anonymised data. If the current workspace hasn't opted
    # in, we withhold the pooled patterns and tell them how to unlock them.
    if opted_in:
        pooled = pooled_patterns(workspace_id, include_sample=True)
        # Add human-readable label to each pattern so the UI doesn't need a map.
        for p in pooled:
            p["label"] = _feature_label(p["change_feature"])
        pooled_locked = False
        top = top_patterns_for_prompt(workspace_id, None, 5)
        next_steps = []
        for p in top:
            effect = p.get("effect", p.get("mean_effect", 0))
            if effect > 0:
                label = _feature_label(p["change_feature"])
                src = "across similar sellers" if p.get("source") == "pooled" else "from your own history"
                next_steps.append(
                    f"{label} — sellers who do this see around {effect*100:+.0f}% more sales {src}."
                )
        next_steps = next_steps[:5]
    else:
        pooled = []
        pooled_locked = True
        next_steps = []

    return {
        "timeline": timeline,
        "units_by_marketplace": mp_units,
        "total_units_30d": sum(mp_units.values()),
        "pooled_patterns": pooled,
        "pooled_locked": pooled_locked,
        "next_steps": next_steps,
        "pooling_opt_in": opted_in,
    }
