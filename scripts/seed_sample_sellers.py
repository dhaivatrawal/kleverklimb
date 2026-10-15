#!/usr/bin/env python3
"""
Seed 12 SAMPLE workspaces for testing the outcome-learning pipeline (B7).

Creates:
  - 12 workspaces across 3 categories (Toys & Games, Beauty & Health, Electronics & Tech)
  - Each with 2–3 listings across 3–5 marketplaces
  - Listing version histories with realistic change sequences
  - Sales outcomes with planted known effects:
      benefit_led_title → +15% on etsy
      size_guide_in_top_bullets → +8% on ebay

All data is marked source="sample". Filter from real data with:
    WHERE source != 'sample'

Run:  venv/bin/python scripts/seed_sample_sellers.py
"""
from __future__ import annotations

import os, random, sys
from datetime import date, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from app.db import init_db, get_session, Workspace, Listing, ListingVersion, ListingOutcome
from app.change_features import extract_features

CATEGORIES = ["Toys & Games", "Beauty & Health", "Electronics & Tech"]
MARKETPLACES = ["amazon", "etsy", "ebay", "shopify", "notonthehighstreet"]
rng = random.Random(42)  # fixed seed for reproducibility

BRAND_NAMES = [
    ("Little Stars", "Toys & Games", "Children's wooden educational toys"),
    ("Tiny Builders", "Toys & Games", "STEM building kits for kids"),
    ("Play&Grow", "Toys & Games", "Sensory play products"),
    ("Bloom Beauty", "Beauty & Health", "Natural UK skincare"),
    ("Pure Glow", "Beauty & Health", "Vegan cosmetics"),
    ("The Herb Collective", "Beauty & Health", "Botanical health products"),
    ("TechNest UK", "Electronics & Tech", "Smart home accessories"),
    ("PixelKit", "Electronics & Tech", "DIY electronics kits"),
    ("Bright Circuits", "Electronics & Tech", "LED and lighting products"),
    ("Oak & Thread", "Toys & Games", "Handmade wooden toys"),
    ("Glow Lab", "Beauty & Health", "Science-backed skincare"),
    ("ConnectPro", "Electronics & Tech", "Cable and connectivity solutions"),
]

# Planted effects: change_feature → {marketplace: multiplier}
PLANTED_EFFECTS = {
    "benefit_led_title": {"etsy": 1.15, "default": 1.02},
    "size_guide_in_top_bullets": {"ebay": 1.08, "default": 1.01},
    "gift_messaging": {"etsy": 1.06, "notonthehighstreet": 1.10, "default": 1.01},
}

BENEFIT_TITLES = [
    "Perfect {} for curious young learners",
    "Ideal {} — award-winning quality",
    "Best-loved {} trusted by UK families",
    "Premium {} for everyday excellence",
]
PLAIN_TITLES = [
    "{} product",
    "Quality {} item",
    "Our {} range",
    "{} collection",
]


def _noisy_units(base: int, noise: float = 0.25) -> int:
    return max(0, int(base * rng.uniform(1 - noise, 1 + noise)))


def _apply_effects(base_units: int, features: list[str], marketplace: str) -> int:
    multiplier = 1.0
    for feat in features:
        for key, mp_map in PLANTED_EFFECTS.items():
            if feat.startswith(key):
                m = mp_map.get(marketplace, mp_map.get("default", 1.0))
                multiplier *= m
    return _noisy_units(int(base_units * multiplier))


def seed():
    init_db()
    session = get_session()

    created = []

    for brand_name, category, usp in BRAND_NAMES:
        ws = Workspace(
            company_name=f"{brand_name} Ltd",
            platform="amazon",
            country="United Kingdom",
            brand_name=brand_name,
            category=category,
            usp=usp,
            communication_style="benefit_driven",
            budget_tier="mid",
            target_audience="UK shoppers",
            keywords="quality, UK, handmade",
            pooling_opt_in=1,  # all sample sellers opt in so pooling works
        )
        session.add(ws)
        session.flush()

        n_listings = rng.randint(2, 3)
        n_marketplaces = rng.randint(3, 5)
        sel_marketplaces = rng.sample(MARKETPLACES, n_marketplaces)

        for li in range(n_listings):
            product_name = f"Sample {category} Product {li + 1} — {brand_name}"
            sku = f"SMPL-{ws.id}-{li}"
            mp = sel_marketplaces[li % len(sel_marketplaces)]

            # v1: plain title
            plain = rng.choice(PLAIN_TITLES).format(category.split()[0].lower())
            v1_content = {
                "title": plain,
                "bullets": ["Good quality", "UK made", "Fast delivery"],
                "description": "A reliable product for everyday use.",
                "keyword_block": "quality, reliable",
            }

            # v2: benefit-led title (plant the effect)
            benefit = rng.choice(BENEFIT_TITLES).format(category.split()[0].lower())
            v2_content = {
                "title": benefit,
                "bullets": ["Perfect for curious learners", "UK made", "Fast delivery"],
                "description": "Loved by UK families for quality and fun.",
                "keyword_block": "quality, reliable, gift, award-winning",
            }

            # v3: add size guide (plant the second effect)
            v3_content = {
                **v2_content,
                "bullets": [
                    "Perfect for curious learners",
                    "UK Size guide: fits ages 3–8",
                    "UK made",
                    "Fast delivery",
                    "Great gift idea",
                ],
            }

            listing = Listing(
                workspace_id=ws.id,
                product_name=product_name,
                sku=sku,
                marketplace=mp,
                inputs={"product_name": product_name},
                title=v3_content["title"],
                bullets=v3_content["bullets"],
                description=v3_content["description"],
                keyword_block=v3_content["keyword_block"],
                prompt_version="listing_v1",
                listing_version=3,
            )
            session.add(listing)
            session.flush()

            today = date.today()
            base_date = today - timedelta(days=60)

            # Version history
            feats_v2 = extract_features(v1_content, v2_content)
            feats_v3 = extract_features(v2_content, v3_content)

            for ver, content, feats, trigger, days_offset in [
                (1, v1_content, [], "generate", 0),
                (2, v2_content, feats_v2, "refine", 14),
                (3, v3_content, feats_v3, "refine", 28),
            ]:
                from datetime import datetime as dt
                ts = dt.combine(base_date + timedelta(days=days_offset), dt.min.time())
                snap = ListingVersion(
                    listing_id=listing.id,
                    version=ver,
                    marketplace=mp,
                    trigger=trigger,
                    content=content,
                    prompt_version="listing_v1",
                    change_features=feats,
                    created_at=ts,
                )
                session.add(snap)

            # Outcomes: one window before v2, one after v2, one after v3
            base_units = rng.randint(8, 25)

            for period_offset, window_size, features_active, days_from_base in [
                (0, 14, [], 0),           # before v2
                (14, 14, feats_v2, 14),   # after v2 (benefit_led_title)
                (28, 14, feats_v3, 28),   # after v3 (+ size_guide)
            ]:
                units = _apply_effects(base_units, features_active, mp)
                ps = base_date + timedelta(days=days_from_base)
                pe = ps + timedelta(days=window_size)
                outcome = ListingOutcome(
                    listing_id=listing.id,
                    workspace_id=ws.id,
                    marketplace=mp,
                    period_start=ps,
                    period_end=pe,
                    units=units,
                    units_sold=units,
                    revenue=round(units * rng.uniform(8.0, 35.0), 2),
                    sessions=_noisy_units(units * 10),
                    source="sample",
                    period_label=ps.strftime("%b %Y"),
                )
                session.add(outcome)

        session.commit()
        created.append(ws.company_name)
        print(f"  Created: {ws.company_name} (id={ws.id}, category={category})")

    session.close()
    print(f"\nSeeded {len(created)} SAMPLE workspaces. "
          "Filter with source != 'sample' to exclude from real analysis.")


if __name__ == "__main__":
    seed()
