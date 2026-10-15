"""
Competitor discovery + curation (free, no paid APIs).

Flow:
  1. discover_competitors: Claude proposes likely competitors from market
     knowledge (labelled "AI-discovered — not live search"). Removed ones from
     past curation are excluded so discovery improves over time.
  2. The user keeps relevant ones / removes irrelevant ones (curation). Removals
     are persisted as a feedback signal.
  3. competitor_profile: per-competitor AI-ESTIMATED metrics (price band, rating,
     sentiment themes, estimated monthly sales trend + surge months). Every
     number is modelled, not reported — the UI labels it "Estimated".

Nothing here scrapes or calls a paid API. When a real data provider is added
later, competitor_profile is where live numbers would replace the estimates.
"""
from __future__ import annotations

import json
import re

from app.ai_clients import ask, default_provider
from app.config import settings
from app.db import Competitor, Workspace, get_session

# Sample/estimated fields that must be HIDDEN when DEMO_MODE is off (Phase 1 §5).
# Real fetched fields (inside `live`) are never gated.
_SAMPLE_FIELDS = (
    "est_price_band", "est_rating", "est_review_count", "est_monthly_units",
    "est_monthly_revenue_gbp", "trend", "trend_points", "surges", "surge_weeks",
    "sales_trend_12w", "sentiment", "sentiment_themes", "stock_signal",
    "assortment_note",
)


def _gate_sample_fields(profile: dict) -> dict:
    """
    Enforce DEMO_MODE. When off: strip sample/estimated fields and return an
    honest 'sample_unavailable' reason instead of fabricated numbers. Real
    fetched fields (profile['live']) always remain. When on: keep sample fields
    but flag demo_mode so the UI can watermark them.
    """
    demo = settings.DEMO_MODE
    out = dict(profile)
    out["demo_mode"] = demo
    live = out.get("live") or {}
    has_live = bool(live.get("fetched"))

    if demo:
        return out

    # DEMO_MODE off: remove sample fields, but keep any that came from live fetch.
    live_price = live.get("price") or live.get("per_unit")
    live_rating = live.get("rating")
    live_reviews = live.get("review_count")
    for f in _SAMPLE_FIELDS:
        if f == "est_price_band" and live_price:
            continue
        if f == "est_rating" and live_rating:
            continue
        if f == "est_review_count" and live_reviews:
            continue
        out.pop(f, None)
    out["sample_unavailable"] = (
        "Estimated competitor metrics require licensed market data, which isn't "
        "enabled. Real fields fetched from the public listing are shown where "
        "available."
    ) if not has_live else None
    return out


def _parse_json(raw: str, fallback):
    if not raw:
        return fallback
    fenced = re.search(r"```(?:json)?\s*([\[{].*[\]}])\s*```", raw, flags=re.DOTALL)
    candidate = fenced.group(1) if fenced else raw
    if not fenced:
        m = re.search(r"[\[{].*[\]}]", candidate, flags=re.DOTALL)
        if m:
            candidate = m.group(0)
    try:
        return json.loads(candidate)
    except Exception:
        return fallback


def _ws(session, workspace_id: int) -> Workspace:
    ws = session.get(Workspace, workspace_id)
    if ws is None:
        raise ValueError(f"Workspace {workspace_id} not found")
    return ws


def discover_competitors(workspace_id: int, count: int = 6, listing_id: int | None = None) -> dict:
    """Ask the AI for likely competitors.
    When listing_id is provided, uses that listing's product details (title, product name,
    keywords) for much more specific discovery rather than generic workspace-level data."""
    session = get_session()
    ws = _ws(session, workspace_id)
    removed = [
        c.name
        for c in session.query(Competitor)
        .filter(Competitor.workspace_id == workspace_id, Competitor.status == "removed")
        .all()
    ]
    existing = {
        c.name.lower()
        for c in session.query(Competitor)
        .filter(Competitor.workspace_id == workspace_id)
        .all()
    }

    # Use listing context if provided — much more specific than workspace alone.
    product_context = None
    if listing_id:
        from app.db import Listing
        lst = session.get(Listing, listing_id)
        if lst:
            bullets_text = " ".join(lst.bullets or [])[:300]
            product_context = {
                "product_name": lst.product_name or "",
                "title": lst.title or "",
                "keywords": lst.keyword_block or ws.keywords or "",
                "description_snippet": (lst.description or "")[:200],
                "marketplace": lst.marketplace or ws.platform,
            }

    session.close()

    avoid = f"Do NOT suggest these (user marked them irrelevant): {', '.join(removed)}.\n" if removed else ""
    from app.prompts import competitor as competitor_prompt

    if product_context:
        prompt = competitor_prompt.build_discover_from_listing(ws, product_context, count, avoid)
    else:
        prompt = competitor_prompt.build_discover(ws, count, avoid)

    try:
        raw = ask(default_provider(), prompt)
    except Exception as exc:  # noqa: BLE001
        return {"candidates": [], "error": str(exc)}

    rows = _parse_json(raw, [])
    if not isinstance(rows, list):
        rows = []

    # Persist new candidates as 'kept' by default (user removes the irrelevant).
    session = get_session()
    saved = []
    for r in rows:
        name = (r.get("name") or "").strip()
        if not name or name.lower() in existing:
            continue
        c = Competitor(
            workspace_id=workspace_id,
            name=name,
            product=r.get("product"),
            marketplace=r.get("marketplace") or ws.platform,
            why_competes=r.get("why_competes"),
            source="ai_discovered",
            status="kept",
            est_metrics={"est_price_band": r.get("est_price_band")},
        )
        session.add(c)
        session.flush()
        saved.append(_to_dict(c))
        existing.add(name.lower())
    session.commit()
    session.close()
    from app import search_provider

    return {
        "candidates": saved,
        "verification": "unverified_suggestion",
        "source_label": (
            "AI-suggested competitors (unverified) — confirm by adding a listing "
            "URL, or enable a search provider for live results."
            if not search_provider.enabled()
            else "From configured search provider."
        ),
        "search_enabled": search_provider.enabled(),
    }


def add_competitor(workspace_id: int, name: str, url: str | None = None, note: str | None = None) -> dict:
    session = get_session()
    _ws(session, workspace_id)

    live = None
    fetch_note = None
    if url:
        from app import page_fetcher

        live = page_fetcher.fetch_listing(url)
        if live.get("status") == "ok":
            # Prefer the REAL fetched name over whatever the user typed.
            name = live.get("name") or name
        else:
            fetch_note = live.get("message")

    # Store any real fetched fields so the profile can show them as "Live".
    est: dict = {}
    if live and live.get("status") == "ok":
        est["live"] = {
            "name": live.get("name"),
            "price": live.get("price"),
            "per_unit": live.get("per_unit"),
            "pack_size": live.get("pack_size"),
            "variants": live.get("variants") or [],
            "rating": live.get("rating"),
            "review_count": live.get("review_count"),
            "trustpilot_handle": live.get("trustpilot_handle"),
            "trustpilot_url": live.get("trustpilot_url"),
            "site": live.get("site"),
            "fetched": True,
        }

    c = Competitor(
        workspace_id=workspace_id,
        name=name or (url or "Competitor"),
        url=url,
        why_competes=note,
        source="user_added",
        status="kept",
        est_metrics=est or None,
    )
    session.add(c)
    session.commit()
    out = _to_dict(c)
    out["fetch_status"] = (live or {}).get("status") if url else None
    out["fetch_note"] = fetch_note
    session.close()
    return out


def refetch(competitor_id: int) -> dict:
    """Re-fetch the live listing for a competitor that has a URL, updating its
    stored live fields. Returns the fresh live block + status."""
    session = get_session()
    c = session.get(Competitor, competitor_id)
    if c is None:
        session.close()
        raise ValueError(f"Competitor {competitor_id} not found")
    url = c.url
    if not url:
        session.close()
        return {"status": "error", "message": "This competitor has no URL to fetch."}

    from app import page_fetcher

    live = page_fetcher.fetch_listing(url)
    # IMPORTANT: build a NEW dict so SQLAlchemy detects the JSON column change.
    # Mutating the existing est_metrics dict in place is NOT persisted.
    import copy

    est = copy.deepcopy(c.est_metrics or {})
    if live.get("status") == "ok":
        est["live"] = {
            "name": live.get("name"),
            "price": live.get("price"),
            "per_unit": live.get("per_unit"),
            "pack_size": live.get("pack_size"),
            "variants": live.get("variants") or [],
            "rating": live.get("rating"),
            "review_count": live.get("review_count"),
            "trustpilot_handle": live.get("trustpilot_handle"),
            "trustpilot_url": live.get("trustpilot_url"),
            "site": live.get("site"),
            "fetched": True,
            "fetched_at": _now_iso(),
        }
        est["has_live"] = True
        # Overwrite the displayed metrics with the fresh live values.
        if live.get("price"):
            est["est_price_band"] = live["price"]
        if live.get("rating"):
            try:
                est["est_rating"] = float(live["rating"])
            except Exception:
                pass
        if live.get("review_count"):
            try:
                est["est_review_count"] = int(str(live["review_count"]).replace(",", ""))
            except Exception:
                pass
        if live.get("name"):
            c.name = live["name"]
        c.est_metrics = est
        session.commit()
    out = {"status": live.get("status"), "message": live.get("message"), "live": est.get("live")}
    session.close()
    return out


def _now_iso() -> str:
    from datetime import datetime, timezone
    return datetime.now(timezone.utc).isoformat()


def _live_label(live: dict) -> str:
    """Honest label naming ONLY the fields actually fetched live."""
    got = []
    if live.get("price") or live.get("per_unit"):
        got.append("price")
    if live.get("rating"):
        got.append("rating")
    if live.get("review_count"):
        got.append("reviews")
    site = live.get("site", "the listing")
    if got:
        fields = ", ".join(got)
        base = f"{fields.capitalize()} fetched live from {site}."
    else:
        base = f"Fetched from {site}."
    extras = " Sales/revenue are sample data."
    if live.get("trustpilot_handle") and not live.get("rating"):
        extras += " Reviews available on Trustpilot (live via their API post-launch)."
    return base + extras


def set_status(competitor_id: int, status: str) -> dict:
    """Keep or remove a competitor. Removal is a feedback signal for discovery."""
    if status not in ("kept", "removed"):
        raise ValueError("status must be 'kept' or 'removed'")
    session = get_session()
    c = session.get(Competitor, competitor_id)
    if c is None:
        session.close()
        raise ValueError(f"Competitor {competitor_id} not found")
    c.status = status
    session.commit()
    out = _to_dict(c)
    session.close()
    return out


def list_competitors(workspace_id: int, only_kept: bool = False) -> list[dict]:
    session = get_session()
    q = session.query(Competitor).filter(Competitor.workspace_id == workspace_id)
    if only_kept:
        q = q.filter(Competitor.status == "kept")
    rows = [_to_dict(c) for c in q.order_by(Competitor.created_at.desc()).all()]
    session.close()
    return rows


def competitor_profile(competitor_id: int) -> dict:
    """
    AI-ESTIMATED intelligence profile for one competitor. All figures are
    modelled from market knowledge, NOT reported/live data. Cached on the row.
    """
    session = get_session()
    c = session.get(Competitor, competitor_id)
    if c is None:
        session.close()
        raise ValueError(f"Competitor {competitor_id} not found")
    ws = session.get(Workspace, c.workspace_id)
    name, product, category = c.name, c.product, ws.category if ws else None
    cached = c.est_metrics or {}
    session.close()

    live = cached.get("live")  # real fetched fields, if this competitor had a URL

    # Reuse cached profile only if it's the current format version. Even then,
    # always surface the LATEST live block (variants, subscription, price) so a
    # re-fetch is reflected without regenerating the whole AI profile.
    if cached.get("_profiled") and cached.get("_v") == 3:
        result = dict(cached)
        if live and live.get("fetched"):
            result["has_live"] = True
            result["live"] = live
            if live.get("price"):
                result["est_price_band"] = live["price"]
            # Only override rating/reviews when we genuinely fetched them.
            if live.get("rating"):
                try:
                    result["est_rating"] = float(live["rating"])
                except Exception:
                    pass
            if live.get("review_count"):
                try:
                    result["est_review_count"] = int(str(live["review_count"]).replace(",", ""))
                except Exception:
                    pass
            result["estimate_label"] = _live_label(live)
        return _gate_sample_fields(result)

    # Build the real calendar for the trailing 12 weeks so labels are accurate
    # dates (e.g. "9 Dec"), not "W1..W12". The AI only supplies units + reasons.
    from datetime import date, timedelta

    today = date.today()
    week_starts = [today - timedelta(weeks=(11 - i)) for i in range(12)]
    week_labels = [d.strftime("%-d %b") for d in week_starts]  # "9 Dec"
    calendar_hint = ", ".join(
        f"W{i} = week of {lbl}" for i, lbl in enumerate(week_labels)
    )

    prompt = (
        "Produce an ESTIMATED competitor intelligence profile for ONE SPECIFIC "
        "PRODUCT sold by a UK e-commerce competitor (not the brand as a whole — "
        "focus on this exact product). These are MODELLED ESTIMATES from general "
        "market knowledge, not real reported figures. Give plausible values.\n\n"
        f"Competitor brand: {name}\nSpecific product: {product}\nCategory: {category}\n\n"
        "The trend covers the last 12 weeks with these real dates:\n"
        f"{calendar_hint}\n\n"
        "For any week where sales likely spiked, give a concrete, plausible "
        "REASON tied to that date (e.g. UK seasonal demand, Black Friday/Cyber "
        "Monday, Christmas gifting, Boxing Day sales, a bank holiday, "
        "back-to-school, a weather event, or a likely promotion). Reasons must "
        "make sense for the product and the calendar date.\n\n"
        "Return ONLY JSON:\n"
        "{\n"
        '  "est_price_band": "£X–£Y",\n'
        '  "est_rating": 4.3,\n'
        '  "est_review_count": 1200,\n'
        '  "est_monthly_units": 850,\n'
        '  "est_monthly_revenue_gbp": 14000,\n'
        '  "trend": [ {"week_units": 120}, ... exactly 12 objects in date order ],\n'
        '  "surges": [ {"week_index": 5, "reason": "why it likely spiked on that date"} ],\n'
        '  "sentiment": {"positive": 0.7, "neutral": 0.2, "negative": 0.1},\n'
        '  "sentiment_themes": {"loved": ["..."], "complaints": ["..."]},\n'
        '  "stock_signal": "in_stock | low_stock | frequently_out",\n'
        '  "assortment_note": "one line on how this product fits their range"\n'
        "}"
    )
    try:
        raw = ask(default_provider(), prompt)
    except Exception as exc:  # noqa: BLE001
        return {**cached, "error": str(exc), "sample_data": True}

    data = _parse_json(raw, {})
    if not isinstance(data, dict):
        data = {}

    # Assemble dated trend points and enrich surges with the real date + label.
    raw_trend = data.get("trend") or []
    units = []
    for i in range(12):
        try:
            units.append(int(raw_trend[i].get("week_units")))
        except Exception:
            units.append(0)
    data["trend_points"] = [
        {"date": week_starts[i].isoformat(), "label": week_labels[i], "units": units[i]}
        for i in range(12)
    ]
    surges = []
    for s in data.get("surges") or []:
        try:
            idx = int(s.get("week_index"))
        except Exception:
            continue
        if 0 <= idx < 12:
            surges.append(
                {
                    "index": idx,
                    "date": week_starts[idx].isoformat(),
                    "label": week_labels[idx],
                    "month": week_starts[idx].strftime("%B %Y"),
                    "reason": s.get("reason", ""),
                }
            )
    data["surges"] = surges
    # Keep flat arrays too for any simple consumers.
    data["sales_trend_12w"] = units
    data["surge_weeks"] = [s["index"] for s in surges]

    data["estimated"] = True
    data["sample_data"] = True
    data["data_source"] = "sample"  # flips to "keepa"/"jungle_scout"/etc. later
    data["estimate_label"] = (
        "Sample data for demonstration — not real competitor figures. Live data "
        "integrates with third-party providers (e.g. Keepa) after launch."
    )
    data["_profiled"] = True
    data["_v"] = 3
    # Merge with any existing data, then cache.
    merged = {**cached, **data}

    # If we have REAL fetched values from the pasted URL, let them override the
    # sample ones and flag which fields are live vs sample.
    if live and live.get("fetched"):
        merged["live"] = live
        merged["has_live"] = True
        if live.get("price"):
            merged["est_price_band"] = live["price"]
        if live.get("rating"):
            try:
                merged["est_rating"] = float(live["rating"])
            except Exception:
                pass
        if live.get("review_count"):
            try:
                merged["est_review_count"] = int(str(live["review_count"]).replace(",", ""))
            except Exception:
                pass
        merged["estimate_label"] = (
            f"Price, rating & reviews fetched live from {live.get('site','the listing')}. "
            "Sales/revenue figures are sample data (live via providers post-launch)."
        )

    session = get_session()
    c = session.get(Competitor, competitor_id)
    if c is not None:
        c.est_metrics = merged  # cache the FULL profile (toggling DEMO_MODE keeps data)
        session.commit()
    session.close()
    return _gate_sample_fields(merged)  # but return gated per DEMO_MODE


def _to_dict(c: Competitor) -> dict:
    live_fetched = bool((c.est_metrics or {}).get("live", {}).get("fetched"))
    # Verification status (Phase 1 §6): a competitor is only "verified" once we
    # have real public-fetch data (or the user added/confirmed it). AI-discovered
    # competitors are unverified suggestions until then.
    if live_fetched:
        verification = "verified_public_data"
    elif c.source == "user_added":
        verification = "user_added"
    else:
        verification = "unverified_suggestion"
    return {
        "id": c.id,
        "workspace_id": c.workspace_id,
        "name": c.name,
        "product": c.product,
        "marketplace": c.marketplace,
        "url": c.url,
        "why_competes": c.why_competes,
        "source": c.source,
        "status": c.status,
        "verification": verification,
        # Which data source backs this competitor's shown fields.
        "data_source": "public_fetch" if live_fetched else "ai_suggested",
        "est_metrics": c.est_metrics or {},
    }
