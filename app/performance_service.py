"""
Personalization Layer B — performance / sales learning.

This is "real-when-fed": it never fabricates sales. Until the user records
outcomes for their listings, it clearly says so. Once outcomes exist, it splits
the workspace's listings into higher/lower performers and finds which keywords
and attributes are over-represented in the winners — and flags the "missing
spark" for underperformers (winning signals absent from a weak listing).
"""
from __future__ import annotations

import re
from collections import Counter

from app import scoring
from app.db import Listing, ListingOutcome, get_session


def record_outcome(
    listing_id: int,
    units_sold: int = 0,
    views: int = 0,
    conversion_rate: float | None = None,
    period_label: str | None = None,
) -> dict:
    session = get_session()
    listing = session.get(Listing, listing_id)
    if listing is None:
        session.close()
        raise ValueError(f"Listing {listing_id} not found")
    if conversion_rate is None and views:
        conversion_rate = round(units_sold / views, 4)
    outcome = ListingOutcome(
        listing_id=listing_id,
        workspace_id=listing.workspace_id,
        units_sold=units_sold,
        views=views,
        conversion_rate=conversion_rate,
        period_label=period_label,
    )
    session.add(outcome)
    session.commit()
    oid = outcome.id
    session.close()
    return {"id": oid, "listing_id": listing_id, "units_sold": units_sold}


def _listing_text(listing: Listing) -> str:
    bullets = " ".join(listing.bullets or [])
    return " ".join(
        filter(None, [listing.title, bullets, listing.description, listing.keyword_block])
    )


def _keywords(text: str) -> set[str]:
    words = re.findall(r"[a-zA-Z]{4,}", (text or "").lower())
    stop = {"with", "your", "this", "that", "from", "have", "will", "made", "than", "very", "more"}
    return {w for w in words if w not in stop}


def analyze_performance(workspace_id: int) -> dict:
    """
    Returns winners vs losers signal analysis for the workspace, or a clear
    "record outcomes to enable this" message when there's no outcome data.
    """
    session = get_session()
    listings = (
        session.query(Listing).filter(Listing.workspace_id == workspace_id).all()
    )
    # Best (most recent) outcome per listing.
    scored: list[tuple[Listing, float]] = []
    for lst in listings:
        outcomes = (
            session.query(ListingOutcome)
            .filter(ListingOutcome.listing_id == lst.id)
            .order_by(ListingOutcome.recorded_at.desc())
            .all()
        )
        if not outcomes:
            continue
        o = outcomes[0]
        # Rank primarily by units sold, then by conversion.
        metric = (o.units_sold or 0) + (o.conversion_rate or 0) * 100
        scored.append((lst, metric))
    session.close()

    if len(scored) < 2:
        return {
            "enabled": False,
            "message": (
                "Record outcomes (units sold / views) for at least two listings "
                "to unlock performance learning. No sales data is ever invented."
            ),
            "listings_with_outcomes": len(scored),
        }

    scored.sort(key=lambda x: x[1], reverse=True)
    half = max(len(scored) // 2, 1)
    winners = scored[:half]
    losers = scored[half:]

    winner_kw: Counter[str] = Counter()
    for lst, _ in winners:
        winner_kw.update(_keywords(_listing_text(lst)))
    loser_kw: Counter[str] = Counter()
    for lst, _ in losers:
        loser_kw.update(_keywords(_listing_text(lst)))

    # Keywords over-represented in winners.
    winning_signals = [
        kw for kw, c in winner_kw.most_common(30)
        if c > loser_kw.get(kw, 0)
    ][:12]

    # "Missing spark": winning signals absent from each underperformer.
    missing_spark = []
    for lst, metric in losers:
        text_kw = _keywords(_listing_text(lst))
        missing = [kw for kw in winning_signals if kw not in text_kw][:6]
        # Also surface structural attribute gaps vs the top winner.
        top_winner_text = _listing_text(winners[0][0])
        attr_missing = scoring.missing_attributes(_listing_text(lst), top_winner_text)
        missing_spark.append(
            {
                "listing_id": lst.id,
                "product_name": lst.product_name,
                "metric": round(metric, 2),
                "missing_keywords": missing,
                "missing_attributes": attr_missing,
            }
        )

    return {
        "enabled": True,
        "winners": [
            {"listing_id": l.id, "product_name": l.product_name, "metric": round(m, 2)}
            for l, m in winners
        ],
        "winning_signals": winning_signals,
        "underperformers": missing_spark,
        "note": (
            "Signals are derived only from your own recorded outcomes. More "
            "data sharpens the analysis."
        ),
    }
