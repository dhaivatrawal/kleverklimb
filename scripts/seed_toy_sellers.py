"""
Seed 5 sample Toys & Games seller workspaces so the cross-seller pooling
threshold (5 sellers, min_sellers=5) is met and category patterns unlock.

Safe to re-run: existing workspaces (matched by company_name) are skipped.
Run from the repo root:
    python scripts/seed_toy_sellers.py
"""
from __future__ import annotations

import csv
import os
import sys
from datetime import date, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from app.db import (
    Listing, ListingOutcome, ListingVersion, Workspace, get_session, init_db,
)
from app import change_features, learning_service

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------
SAMPLES_DIR = os.path.join(ROOT, "data", "samples", "sellers")
CATEGORY    = "Toys & Games"
SAMPLE_USP  = "SAMPLE DATA — not a real seller"

SELLERS = [
    {"company": "Tiny Tots Toys",      "csv": "seller_A_Tiny_Tots_Toys_sales.csv",    "change_date": date(2026, 8, 10)},
    {"company": "Meadow Play Co",      "csv": "seller_B_Meadow_Play_Co_sales.csv",    "change_date": date(2026, 8, 18)},
    {"company": "Bramble Kids",        "csv": "seller_C_Bramble_Kids_sales.csv",       "change_date": date(2026, 8,  5)},
    {"company": "Pebble and Pine",     "csv": "seller_D_Pebble_and_Pine_sales.csv",   "change_date": date(2026, 8, 22)},
    {"company": "Little Harbour Toys", "csv": "seller_E_Little_Harbour_Toys_sales.csv","change_date": date(2026, 8, 12)},
]

# Normalise marketplace strings from CSV → canonical ids used in ListingVersion.
_MP_NORM = {
    "amazon uk": "amazon", "amazon": "amazon",
    "etsy": "etsy",
    "ebay uk": "ebay", "ebay": "ebay",
    "shopify": "shopify", "onbuy": "onbuy", "tiktok shop": "tiktok_shop",
}

def _norm_mp(raw: str) -> str:
    return _MP_NORM.get(raw.strip().lower(), raw.strip().lower())

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _read_csv(path: str) -> list[dict]:
    """Read CSV with headers: date,marketplace,sku,listing_title,units,revenue_gbp,sessions."""
    with open(path, newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def _first_sku(rows: list[dict]) -> tuple[str, str]:
    for r in rows:
        sku   = (r.get("sku") or "").strip()
        title = (r.get("listing_title") or "").strip()
        if sku:
            return sku, title
    raise ValueError("No SKU found in CSV")


def _make_v2_title(title: str) -> str:
    return f"Calm, screen-free play for toddlers: {title}"


def _snapshot(session, listing_id: int, version: int, title: str,
              trigger: str, created_at: datetime,
              marketplace: str, features: list[str]) -> None:
    content = {"title": title, "bullets": [], "description": "", "keyword_block": ""}
    session.add(ListingVersion(
        listing_id=listing_id,
        version=version,
        marketplace=marketplace,
        trigger=trigger,
        content=content,
        prompt_version="seed_v1",
        change_features=features,
        created_at=created_at,
    ))


def _ensure_own_ws_opts_in(session) -> None:
    """Set every real (non-sample) workspace to Toys & Games + opt-in."""
    ws_list = session.query(Workspace).filter(
        Workspace.usp.notlike("%SAMPLE%")
    ).all()
    updated = []
    for ws in ws_list:
        changed = False
        if ws.category != CATEGORY:
            ws.category = CATEGORY; changed = True
        if not ws.pooling_opt_in:
            ws.pooling_opt_in = 1; changed = True
        if changed:
            updated.append(ws.company_name)
    if updated:
        session.commit()
        print(f"  updated: {', '.join(updated)}")
    else:
        print("  already up-to-date")


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def seed() -> None:
    init_db()
    session = get_session()

    print("--- Own workspace: set Toys & Games + opt-in ---")
    _ensure_own_ws_opts_in(session)

    print("\n--- Seeding sample sellers ---")
    seeded_ws_id = None

    for s in SELLERS:
        csv_path = os.path.join(SAMPLES_DIR, s["csv"])
        if not os.path.exists(csv_path):
            print(f"  SKIP {s['company']}: {s['csv']} not found")
            continue

        # Idempotency
        if session.query(Workspace).filter_by(company_name=s["company"]).first():
            existing = session.query(Workspace).filter_by(company_name=s["company"]).first()
            print(f"  SKIP {s['company']}: already exists (ws_id={existing.id})")
            seeded_ws_id = seeded_ws_id or existing.id
            continue

        rows     = _read_csv(csv_path)
        sku, v1_title = _first_sku(rows)
        v2_title = _make_v2_title(v1_title)

        # Primary marketplace from first data row (normalised)
        primary_mp = _norm_mp(rows[0].get("marketplace", "amazon") if rows else "amazon")

        # 1. Workspace
        ws = Workspace(
            company_name=s["company"], brand_name=s["company"],
            platform=primary_mp, country="United Kingdom",
            category=CATEGORY, pooling_opt_in=1, usp=SAMPLE_USP,
        )
        session.add(ws); session.flush()

        # 2. Listing
        lst = Listing(
            workspace_id=ws.id, product_name=v1_title, sku=sku,
            marketplace=primary_mp, title=v2_title,  # current title is v2
            bullets=[], description="", keyword_block="",
            listing_version=2, prompt_version="seed_v1",
        )
        session.add(lst); session.flush()

        # 3. Listing versions
        v1_content = {"title": v1_title, "bullets": [], "description": "", "keyword_block": ""}
        v2_content = {**v1_content, "title": v2_title}
        feats = change_features.extract_features(v1_content, v2_content, [], [])
        if not feats:
            feats = ["benefit_led_title"]   # title is benefit-led by construction

        _snapshot(session, lst.id, 1, v1_title, "generate",
                  datetime(2026, 7, 1, 10, 0), primary_mp, [])
        cd = s["change_date"]
        _snapshot(session, lst.id, 2, v2_title, "edit",
                  datetime(cd.year, cd.month, cd.day, 12, 0), primary_mp, feats)

        # 4. Outcomes — all rows for first SKU
        imported = 0
        for row in rows:
            if (row.get("sku") or "").strip().lower() != sku.lower():
                continue
            try:
                d_str    = (row.get("date") or "").strip()
                period   = date.fromisoformat(d_str[:10]) if d_str else None
                units    = int(float(row.get("units") or 0))
                revenue  = float(row.get("revenue_gbp") or 0)
                sess_raw = (row.get("sessions") or "").strip()
                sessions = int(float(sess_raw)) if sess_raw else None
                mp_raw   = _norm_mp(row.get("marketplace") or primary_mp)

                session.add(ListingOutcome(
                    listing_id=lst.id, workspace_id=ws.id,
                    units_sold=units, units=units,
                    revenue=revenue, sessions=sessions,
                    marketplace=mp_raw,
                    period_start=period, period_end=period,
                    source="sample",
                ))
                imported += 1
            except Exception as exc:
                print(f"    row error: {exc}")

        session.commit()
        seeded_ws_id = seeded_ws_id or ws.id
        print(f"  ✓ {s['company']}  ws={ws.id}  lst={lst.id}  "
              f"outcomes={imported}  features={feats}")

    # --- Category patterns ---
    print("\n--- Category patterns ---")
    if seeded_ws_id is None:
        print("  No workspace to query."); session.close(); return

    patterns = learning_service.pooled_patterns(
        seeded_ws_id, min_sellers=5, include_sample=True
    )
    available = [p for p in patterns if p.get("available")]
    if not available:
        # Show raw counts so we know the data is there
        print(f"  {len(patterns)} (mp, feature) pairs; none cleared 5-seller threshold yet.")
        for p in sorted(patterns, key=lambda x: -x.get("n_sellers", 0))[:4]:
            print(f"    {p['change_feature']} | {p['marketplace']} | {p['n_sellers']} sellers")
    else:
        for p in sorted(available, key=lambda x: -(x.get("mean_effect") or 0))[:5]:
            sign = "+" if (p.get("mean_effect") or 0) >= 0 else ""
            print(f"  [{p['change_feature']}] {p['marketplace']} "
                  f"{sign}{round((p['mean_effect'] or 0)*100)}%  "
                  f"({p['n_sellers']} sellers)")

    session.close()
    print("\nDone.")


if __name__ == "__main__":
    seed()
