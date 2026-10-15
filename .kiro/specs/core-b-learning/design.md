# Part B — Design

## New DB tables / columns (additive only)

`listing_versions`: id, listing_id(FK), version(int), marketplace, created_at,
  content(JSON), prompt_version, change_features(JSON list[str]).

Extend `listing_outcomes`: marketplace, period_start(date), period_end(date),
  units(int), revenue(float), sessions(int nullable), source(str default manual).

Add `pooling_opt_in` (INTEGER default 0) to `workspaces`.

## New backend modules

`app/change_features.py` — pure diff, one public function:
  `extract_features(old_content, new_content, old_claims, new_claims) -> list[str]`

`app/attribution.py` — pure:
  `per_seller_effect(outcomes_before, outcomes_after, trend_factor) -> AttributionResult`
  `empirical_bayes_k(effects: list[float]) -> float`
  `adjusted_estimate(own_effect, own_n, category_effect, k) -> float`
  `confidence_label(total_units: int) -> str`

`app/learning_service.py` — orchestrates DB reads + pure functions:
  `snapshot_version(listing_id, trigger)` — called after every write
  `record_outcome(...)` — extends existing (adds new columns)
  `attribution_for_listing(listing_id, marketplace, window_days) -> list[dict]`
  `pooled_patterns(workspace_id) -> list[dict]`  (respects opt-in, 5-seller threshold)
  `top_patterns_for_prompt(workspace_id, marketplace, n) -> list[dict]`
  `whats_working(workspace_id) -> dict`

## listing_v3 prompt (app/prompts/listing.py)
`build_v3(ws, inputs, style_prefix, evidence_summary, patterns_block) -> str`
Patterns block injected after style prefix, before product inputs.

## Integration points
- `listing_service.generate_listing` → also calls `snapshot_version`
- `listing_service.refine_section` → also calls `snapshot_version`
- `listing_service.record_section_edit` → also calls `snapshot_version`
- `listing_service.accept_rewrite` (via evidence_service) → also calls `snapshot_version`
- `generate_listing` checks `top_patterns_for_prompt`; if ≥1, uses listing_v3

## API endpoints
POST /api/workspaces/{id}/outcomes/csv-preview  (upload, parse, return preview)
POST /api/workspaces/{id}/outcomes/csv-import   (import accepted rows)
GET  /api/workspaces/{id}/whats-working
GET  /api/workspaces/{id}/patterns
PATCH /api/workspaces/{id}/pooling-opt-in
GET  /api/listings/{id}/why-this-listing        (patterns used in generation)

## Frontend
- /whats-working route → WhatsWorking page
- ListingDetail gains "Why this listing" panel (below listing card)
- Sidebar link "📈 What's working"
- New CSV import UI on an "Outcomes" tab or standalone page

## Empirical Bayes k estimation (documented)
k = (mean_between_variance) / (mean_within_variance).
With < 5 sellers contributing, k falls back to 40 (conservative shrinkage).
adjusted = (n * own + k * pool) / (n + k).
This shrinks the own estimate toward the category mean when own data is sparse,
and lets own data dominate when n >> k.
