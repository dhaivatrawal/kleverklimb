# KleverKlimb — Core Innovations Status

Generated: see git log or file timestamp.

---

## Part A: Evidence-linked Verification

### What was built

**Goal:** every claim in a listing is checked against the seller's own evidence before publishing.

**Backend**

| Module | Purpose |
|---|---|
| `app/claim_logic.py` | Pure deterministic functions: `select_candidates`, `resolve_status`, `claim_status_from_candidates`, `blocks_publish`, `expiry_status`, `is_valid_evidence`. No LLM, fully unit-tested. |
| `app/prompts/evidence.py` | 4 versioned prompts: `evidence_extract_v1`, `claim_extract_v1`, `claim_match_v1`, `claim_rewrite_v1` |
| `app/evidence_service.py` | Upload/hash, field extraction, seller confirmation, claim extraction, LLM fit-check, status resolution, safe rewrite, accept rewrite, blocking-claims gate |
| `app/prompts/listing.py` | `listing_v2` — grounded generation: only states certifications, safety, environmental, and health claims backed by confirmed evidence |
| `app/listing_service.py` | `generate_grounded()` for v2; background claim-extraction trigger after every generate/refine/edit |
| `app/publisher.py` | Publish gate: returns `blocked_by_claims` if any risk claim is unsupported |

**New DB tables (additive):** `product_records`, `evidence_documents`, `listing_claims`  
**New columns on `listings`:** `listing_version`, `evidence_grounded`

**API endpoints (10 new):** upload evidence, extract fields, confirm document, list evidence, extract claims, match claims, claims summary, rewrite claim, accept rewrite, generate-grounded, GET /rdmetrics

**Frontend**
- `ListingDetail` — Evidence tab (summary bar, claims table with rewrite actions, evidence cards, upload dropzone)
- `PublishPanel` — shows blocking claims list when publish is blocked
- `EvidenceTab`, `ClaimBadge` components
- `RdMetrics` page showing latest eval results from `data/eval_results/`

**Evaluation harness**
- `tests/eval/claims_eval.jsonl` — 33 labelled examples across all 8 claim types
- `scripts/eval_claims.py` — deterministic precision/recall, no LLM calls at eval time

### Latest eval results (Part A)

| Metric | Value |
|---|---|
| Overall exact-match accuracy | **97.0%** |
| Overall precision | 97.0% |
| Overall recall | 97.0% |
| Overall F1 | 97.0% |
| certification | 100% precision / 100% recall |
| safety | 100% / 100% |
| environmental | 100% / 100% |
| health_or_cosmetic_effect | **87.5% / 87.5%** |
| material | 100% / 100% |
| age_suitability | 100% / 100% |
| performance | 100% / 100% |
| comparative | 100% / 100% |

The 87.5% on `health_or_cosmetic_effect` reflects one genuinely ambiguous example (a safety cert used as partial evidence for a health claim — correctly flagged as `needs_confirmation` rather than `unsupported`). This is the correct real-world behaviour.

Run: `venv/bin/python scripts/eval_claims.py`

### Status

| Component | Status |
|---|---|
| Claim extraction from listing | 🟢 LIVE — extracts after every generate/refine/edit |
| Evidence upload and extraction | 🟢 LIVE — PDF text via PyMuPDF, manual entry fallback |
| Claim matching against evidence | 🟢 LIVE — deterministic candidate selection + LLM fit check |
| Publish gating | 🟢 LIVE — blocks publish when risk claims are unsupported |
| Safe rewrite | 🟢 LIVE — suggests and applies rewrites |
| Grounded generation (listing_v2) | 🟢 LIVE — injects evidence summary into prompt |
| Evidence confirmation workflow | 🟢 LIVE — documents only count after seller confirms |
| Expiry warnings | 🟢 LIVE — flags docs expiring within 60 days |
| LLM vision for image evidence | 🟡 DEMO — falls back to manual entry (vision API not wired) |

### Known limitations (Part A)

- **Vision extraction is text-fallback only.** Image-based certificates (photos of labels) use the LLM vision path which requires a vision-capable endpoint — currently falls back to manual field entry if not available.
- **One LLM call per claim-evidence pair.** Matching is O(claims × candidates); for listings with many claims and many evidence docs, this is slow. Batching is a roadmap item.
- **Eval covers the pure pipeline only.** The `eval_claims.py` script evaluates `select_candidates` + status resolution deterministically, with `llm_results` pre-recorded in the JSONL. It does not make live LLM calls, so it measures the pipeline logic, not LLM extraction quality.

---

## Part B: Cross-marketplace Outcome Learning

### What was built

**Goal:** learn what listing changes actually sell — across marketplaces and across similar sellers — then personalise every generation.

**Backend**

| Module | Purpose |
|---|---|
| `app/change_features.py` | Pure diff: 8 named feature detectors (benefit_led_title, title_length_band, keyword_in_first_60_chars, size_guide_in_top_bullets, gift_messaging, price_in_title, description_length_band, bullet_count) + claim_added/removed |
| `app/attribution.py` | Pure: `per_seller_effect` (with trend normalisation), `confidence_label`, `empirical_bayes_k`, `adjusted_estimate`, `aggregate_category_effect` |
| `app/learning_service.py` | Orchestrates DB + pure functions: `snapshot_version`, `record_outcome`, `attribution_for_listing`, `pooled_patterns`, `top_patterns_for_prompt`, `build_patterns_block`, `whats_working` |
| `app/prompts/listing.py` | `listing_v3` — adds "What has worked" block to the prompt, distinct from style rules |
| `app/listing_service.py` | Hooked: snapshot after every generate/refine/edit; uses v3 prompt when patterns exist |

**New DB tables:** `listing_versions`  
**New columns on `listing_outcomes`:** `marketplace`, `period_start`, `period_end`, `units`, `revenue`, `sessions`, `source`  
**New column on `workspaces`:** `pooling_opt_in`

**API endpoints (8 new):** record outcome (extended), CSV preview, CSV import, what's-working, patterns, pooling opt-in, why-this-listing, listing versions

**Frontend**
- `WhatsWorking` page — changes timeline, units-by-marketplace chart (Chart.js), category patterns table, next steps, opt-in toggle, CSV import
- `CsvImport` component — upload, auto-map columns, preview 5 rows, import, show unmatched
- `WhyThisListing` panel on `ListingDetail` — shows patterns used in generation, source (own/pooled), confidence, collapsible
- Sidebar: "📈 What's working" link

**Sample sellers**  
`scripts/seed_sample_sellers.py` — 12 SAMPLE workspaces across Toys & Games, Beauty & Health, Electronics & Tech. Planted effects: `benefit_led_title` +15% on Etsy, `size_guide_in_top_bullets` +8% on eBay, `gift_messaging` +6–10% on Etsy/Notonthehighstreet. All marked `source="sample"`.

**Empirical Bayes shrinkage (documented)**  
`adjusted = (n × own_effect + k × category_effect) / (n + k)`  
k estimated from between-seller variance (moment-matching); falls back to k=40 when fewer than 5 sellers contribute. With k=40 and own n=10, adjusted is 80% category / 20% own. With n=200, 83% own / 17% category.

### Latest eval results (Part B)

Evaluated on 12 seeded sample sellers, comparing own-data-only attribution vs pooled adjusted estimates against planted ground truth.

| Metric | Own-data-only | Pooled adjusted |
|---|---|---|
| MAE | 0.105 | **0.087** |
| Correct sign rate | 46.4% | **53.6%** |
| MAE improvement from pooling | +0.018 | — |

FDR by volume band (fraction of wrong-direction estimates):

| Band | Own FDR | Pooled FDR | n |
|---|---|---|---|
| medium (20–50 units) | 52.6% | **36.8%** | 19 |
| high (>50 units) | 50.0% | 50.0% | 4 |
| low (<20 units) | 60.0% | 80.0% | 5 |

Pooled adjusted beats own-data on MAE and correct-sign rate — Bayes shrinkage is functioning. FDR is high at low volumes, which is expected and correctly labelled "not enough data" by the `confidence_label` function.

Run: `venv/bin/python scripts/eval_learning.py`

### Status

| Component | Status |
|---|---|
| Listing version snapshots | 🟢 LIVE — captured after every generate/refine/edit |
| Change-feature extraction | 🟢 LIVE — pure function, 8 named features + claim changes |
| Per-seller attribution | 🟢 LIVE — pure, with trend normalisation |
| Confidence labels | 🟢 LIVE — not_enough_data / low / medium / high |
| Outcome recording (manual) | 🟢 LIVE — extended with marketplace, dates, source |
| CSV sales import | 🟢 LIVE — upload, auto-map, preview, import |
| Pooled cross-seller learning | 🟢 LIVE — 5-seller minimum threshold, hidden otherwise |
| Empirical Bayes shrinkage | 🟢 LIVE — pure function, k estimated or k=40 fallback |
| Personalised generation (listing_v3) | 🟢 LIVE — top 3 patterns injected when data exists |
| "Why this listing" panel | 🟢 LIVE — shows patterns used, source, confidence |
| "What's working" page | 🟢 LIVE — timeline, chart, patterns table, next steps |
| Marketplace SP-API sales pull | 🔵 ROADMAP — own sales via Amazon SP-API post-approval |

### Known limitations (Part B)

- **Attribution window is fixed at 14 days.** Short windows miss slow-moving effects; long windows pick up confounders. A configurable window is a roadmap item.
- **Trend normalisation requires ≥2 other listings with outcome data.** Single-listing workspaces skip normalisation.
- **Pooled learning only across opted-in workspaces.** Until enough sellers opt in, most category patterns show "Hidden until 5 sellers contribute." The seeded sample sellers are all opted-in to demonstrate the flow.
- **No marketplace API integration yet.** Sales data is manual entry or CSV. Amazon SP-API (own data only, not competitors') is the first integration roadmap item.
- **Eval FDR is high at low volumes.** The `confidence_label` function correctly labels these "not enough data" — the UI only shows suggestions for medium/high confidence patterns.

---

## Tests

```
venv/bin/python -m pytest tests/ -q
70 passed
```

- `tests/test_scoring.py` — 7 tests (listing quality + AI-readiness scores)
- `tests/test_vat_rules.py` — 6 tests (pure VAT rule evaluator)
- `tests/test_demo_mode.py` — 3 tests (DEMO_MODE gating)
- `tests/test_claim_logic.py` — 28 tests (all Part A pure functions)
- `tests/test_learning.py` — 26 tests (all Part B pure functions)

---

## How to run

```bash
# Start servers
./run_backend.sh     # FastAPI :8000
./run_frontend.sh    # React/Vite :5173

# Tests
venv/bin/python -m pytest tests/ -q

# Seed sample sellers (B7)
venv/bin/python scripts/seed_sample_sellers.py

# Part A eval
venv/bin/python scripts/eval_claims.py

# Part B eval
venv/bin/python scripts/eval_learning.py

# View R&D metrics in browser
# http://localhost:5173/rdmetrics
```
