"""
Feature 3 — per-seller trend history.
Feature 4 — the cross-seller "moat" dataset. This is the part that
becomes genuinely hard for a competitor to replicate over time, since it
depends on accumulated real usage, not just live API access.

Uses pandas for the aggregate analysis, which is a simple, standard tool
for this kind of correlation work — no custom ML needed to start.
"""
import pandas as pd
from app.db import VisibilityCheck, Product, Seller, get_session


def get_visibility_trend(product_id: int) -> pd.DataFrame:
    """
    Feature 3: returns a per-week mention count for a single product,
    the raw material for a simple line chart in the dashboard.
    """
    session = get_session()
    rows = (
        session.query(VisibilityCheck)
        .filter(VisibilityCheck.product_id == product_id)
        .all()
    )
    session.close()

    if not rows:
        return pd.DataFrame(columns=["week", "mentions"])

    df = pd.DataFrame([
        {"checked_at": r.checked_at, "was_mentioned": r.was_mentioned}
        for r in rows
    ])
    df["week"] = pd.to_datetime(df["checked_at"]).dt.to_period("W").astype(str)
    weekly = df.groupby("week")["was_mentioned"].sum().reset_index()
    weekly.columns = ["week", "mentions"]
    return weekly


def get_category_insights(category: str, min_sample_size: int = 20) -> list[str]:
    """
    Feature 4: looks across ALL sellers in a category (anonymized — only
    aggregate patterns are ever surfaced, never one seller's specific data
    shown to another) and returns simple, honest pattern statements.

    This is intentionally basic statistics (comparing mention rates for
    products whose listings contain a given keyword vs. those that don't),
    not deep ML — the value is in having enough real UK usage data to run
    this at all, which a same-day competitor won't have.

    Returns an empty list until there's enough data to be meaningful —
    state this plainly in the business plan rather than overclaiming
    early results.
    """
    session = get_session()
    rows = (
        session.query(VisibilityCheck, Product, Seller)
        .join(Product, VisibilityCheck.product_id == Product.id)
        .join(Seller, Product.seller_id == Seller.id)
        .filter(Seller.category == category)
        .all()
    )
    session.close()

    if len(rows) < min_sample_size:
        return []  # not enough data yet — honest, not a bug

    df = pd.DataFrame([
        {
            "listing_text": p.listing_text or "",
            "was_mentioned": vc.was_mentioned,
        }
        for vc, p, s in rows
    ])

    # Example simple pattern check: does mentioning "material" correlate
    # with higher mention rates? Extend this with more keywords over time
    # as real data comes in.
    insights = []
    for keyword in ["material", "sustainable", "handmade", "warranty"]:
        has_kw = df[df["listing_text"].str.lower().str.contains(keyword)]
        no_kw = df[~df["listing_text"].str.lower().str.contains(keyword)]
        if len(has_kw) >= 5 and len(no_kw) >= 5:
            rate_with = has_kw["was_mentioned"].mean()
            rate_without = no_kw["was_mentioned"].mean()
            if rate_with > rate_without * 1.1:  # at least 10% relative lift
                # Report an absolute percentage-point gap, which stays honest
                # even when the baseline rate is 0 or tiny. (A relative "% higher"
                # blows up toward infinity as rate_without approaches 0, which
                # produces nonsense like "9000% higher".)
                with_pct = round(rate_with * 100)
                without_pct = round(rate_without * 100)
                gap_pts = with_pct - without_pct
                insights.append(
                    f"Listings mentioning '{keyword}' were mentioned by AI "
                    f"{with_pct}% of the time vs. {without_pct}% for those "
                    f"without it (+{gap_pts} points) in the {category} category."
                )

    return insights
