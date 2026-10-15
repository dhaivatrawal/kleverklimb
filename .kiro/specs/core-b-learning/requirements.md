# Part B — Cross-marketplace Outcome Learning

## Goal
Learn what listing changes actually sell — across marketplaces and across
similar sellers — then personalise every generation with that evidence.

## B1 Version history
Every generate, refine, manual edit, rewrite accept, and publish creates a
`listing_versions` snapshot: listing_id, version (int), marketplace, created_at,
content (JSON: title/bullets/description/keywords), prompt_version,
change_features (list[str]).

`change_features` come from a pure diff function (`app/change_features.py`):
benefit_led_title, title_length_band, keyword_in_first_60_chars,
size_guide_in_top_bullets, gift_messaging, price_in_title,
claim_added:<type>, claim_removed:<type>, description_length_band, bullet_count.

## B2 Sales data without APIs
Extend `listing_outcomes` with: marketplace, period_start (date), period_end
(date), units (int), revenue (float), sessions (int, nullable),
source (manual | csv | sample).

CSV import endpoint: upload CSV, map columns (date, marketplace, SKU/listing,
units, revenue, optional sessions), preview, import, report unmatched rows.
Manual entry unchanged.

## B3 Per-seller attribution (pure functions)
`app/attribution.py` — no I/O, all pure:
- Compare units in [change_date − window, change_date) vs
  [change_date, change_date + window). Default window = 14 days.
- Normalise: divide by overall workspace sales trend in the same period to
  remove seasonality (if < 2 listings or no trend data, skip normalisation).
- If before_units + after_units < 20: status = "not_enough_data", effect = None.
- Output: own_effect (float | None), sample_size (int), confidence
  (not_enough_data | low | medium | high).
  Thresholds: low < 20 units, medium < 50, high ≥ 50.

## B4 Pooled learning across sellers
- `pooling_opt_in` (bool, default False) on `Workspace`.
- Aggregate per (category × marketplace × change_feature) across opted-in
  workspaces only. Minimum 5 distinct workspace_ids per aggregate; otherwise
  hide with "Hidden until 5 sellers contribute (n so far)".
- Adjusted estimate (empirical Bayes shrinkage):
    adjusted = (n × own_effect + k × category_effect) / (n + k)
  k estimated from between-seller variance; fallback k = 40 when < 5 sellers.
  Pure function with tests.
- Never expose another workspace's name, listing text, or sales figures.

## B5 Personalised generation
- Top 3 positive adjusted patterns for seller's category + marketplace.
  Own history first; pooled second.
- Added to the prompt as a separate "What has worked" block (listing_v3 prompt),
  distinct from style rules. Feature-gated: only added when ≥ 1 version with
  outcome data exists.
- "Why this listing looks like this" panel on ListingDetail: shows each pattern,
  its source (own | pooled), and confidence. Toggle to disable.

## B6 "What's working" page (/whats-working)
- Changes timeline table: date, marketplace, change_feature, units before/after,
  own_effect, adjusted_estimate, confidence pill.
- Chart.js bar chart: units by marketplace, last 30 days, plus combined total.
- Category patterns table: respects opt-in and 5-seller threshold.
- 3–5 prioritised next steps based on positive patterns not yet applied.
- Plain-English explanation of the adjusted estimate.

## B7 Sample sellers
`scripts/seed_sample_sellers.py`: 12 SAMPLE workspaces across 3 categories
(Toys & Games, Beauty & Health, Electronics & Tech), 3–5 marketplaces each,
with listing version histories and low-volume noisy sales. Planted effects:
benefit_led_title +15% on etsy, size_guide_in_top_bullets +8% on ebay.
All marked source="sample", watermarked in UI, filterable.

## B8 Evaluation
`scripts/eval_learning.py`: compare own-data-only vs pooled adjusted estimates
on seeded sellers. Metrics: MAE, correct sign rate, false discovery rate by
sales volume band. Save to ./data/eval_results/ and show on R&D metrics page.
