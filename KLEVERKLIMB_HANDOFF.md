# KleverKlimb — Current State Handoff

This document describes every feature that has been built, the tech stack,
what is genuinely live/working, what is demo/sample, and what is not yet built.
Use it to brief another AI or developer on where things stand.

---

## Tech Stack

- **Backend:** Python 3.12, FastAPI, Uvicorn, SQLAlchemy 2 (SQLite now, Postgres-ready), Pydantic v2, pandas, requests, pyyaml, pytest
- **AI layer:** Anthropic Claude default (`claude-sonnet-4-5-20250929`); provider-abstracted — Gemini/OpenAI/Perplexity swappable via env var
- **Frontend:** React 18 + Vite + TypeScript, react-router-dom, Chart.js / react-chartjs-2
- **Run locally:** `./run_backend.sh` (FastAPI on :8000, `--reload`), `./run_frontend.sh` (Vite on :5173)

---

## Project Structure

```
kleverklimb-engine/
  api/            main.py (FastAPI app, ~35 endpoints), schemas.py
  app/
    prompts/      versioned LLM prompt templates (listing_v1, refine_v1, style_v1, competitor_*, analysis_*, geo_*)
    ai_clients.py provider abstraction (ask, default_provider, retry/backoff)
    config.py     settings (API keys, DEMO_MODE, DATABASE_URL)
    db.py         all SQLAlchemy models
    scoring.py    pure heuristic scoring (listing_quality_score, ai_readiness_score)
    listing_service.py  generate + refine + style-learning
    analysis_service.py competitor analysis (scores, gaps, strategy, compliance)
    competitor_service.py discovery, curation, profiles, live fetch
    geo_service.py      GEO / AI-visibility measurement
    vat_rules.py        pure VAT rule evaluator
    uk_rules.py         UK compliance table
    publisher.py        marketplace publishing seam
    page_fetcher.py     public listing fetch (Shopify-aware, honest blocked detection)
    search_provider.py  search API seam (disabled until key set)
    licensed_data_provider.py  competitor estimate seam (disabled until licensed)
    performance_service.py     sales-outcome learning (Layer B)
    edit_tracker.py, visibility_engine.py, trend_aggregator.py, gap_diagnostic.py  legacy engine
  frontend/src/
    pages/   Onboarding, Dashboard, ListingList, ListingWizard, ListingDetail, CompetitorAnalysis
    components/  AppLayout (sidebar), ListingSections, PublishPanel, CompetitorPanel, GeoPanel, Charts
  rules/uk/vat.yaml   3 draft VAT rules
  tests/              pytest: test_scoring.py, test_vat_rules.py, test_demo_mode.py (16 tests)
  .kiro/specs/        phase-1-foundation spec (requirements, design, tasks)
```

---

## Database Models (SQLite, all in app/db.py)

| Table | Purpose |
|---|---|
| workspaces | Brand context (company, platform, category, style, budget, USP, unit price) |
| workspace_categories | Custom categories per workspace |
| listings | Generated listings + inputs + publish fields (barcode, price, quantity, product_type, images, prompt_version) |
| listing_section_edits | Per-section edit/refine history + instruction + prompt_version (personalisation Layer A) |
| listing_outcomes | User-recorded sales/views/conversion (personalisation Layer B — activates when fed) |
| competitors | Per-workspace competitors (source: ai_discovered/user_added, status: kept/removed, est_metrics JSON with live sub-object) |
| competitor_analyses | Stored analysis runs |
| geo_visibility_runs | GEO/AI-visibility runs (queries, results, top_products, share_of_recommendation, time series) |
| publish_connections | Marketplace connections (demo now, OAuth later) |
| publish_records | Publish attempt history |
| sellers, products, visibility_checks, listing_edits, gap_diagnostics | Legacy engine tables |

---

## Features — Status

### ✅ LIVE (real data, working)

**1. Workspace onboarding**
Multi-step wizard: company name, platform (10 options including Amazon/Etsy/eBay/Shopify/Shein/Notonthehighstreet/OnBuy/TikTok/own website), UK-only country (EU shown disabled), category + custom add, brand name, USP, communication style, budget tier, target audience, keywords, competitors, price-per-unit. Workspaces persist; can switch/delete.

**2. Listing AI — generation**
From product inputs, generates a structured UK-localised listing: title (≤150 chars), 5 benefit-led bullets, description (2–4 paras), keyword block, UK compliance note. Uses Claude (or any configured provider). Records the prompt version (`listing_v1`). The prompt explicitly forbids inventing certifications.

**3. Listing AI — per-section AI refine**
Each section (title, bullets, description, keywords) has an individual "Refine with AI" button. Quick-chip presets (Make shorter, More persuasive, etc.) + free-text command box. Every refine logs the instruction + before/after (feeds personalisation). Word/char counts; marketplace title-length hints; Copy per section; Copy all; Undo; manual edit mode.

**4. Listing AI — keyword tag editor**
Keywords rendered as removable green chips. Type/paste to add (comma-split auto). AI refine for the whole keyword set (dedicated presets). All adds/removes logged.

**5. Listing list + reopening saved listings**
"Product Architect" table of all saved listings; click any row to reopen it with all sections editable.

**6. Personalisation Layer A — style learning (LIVE)**
After 5+ edits/refines, the AI summarises the user's consistent style preferences (tone, length, recurring keyword changes, instruction patterns) into 3–5 imperative rules, prepended to future generation prompts. Uses `style_v1` prompt.

**7. Personalisation Layer B — sales learning (real-when-fed)**
`ListingOutcome` model and `performance_service.py` exist. Records units sold, views, conversion. Finds "missing spark" (winner keywords absent from underperformers). Shows "record outcomes to enable this" until fed. Never fabricates sales.

**8. Live public listing fetch (Shopify-aware)**
When a competitor URL is added, `page_fetcher.py` fetches the real public page. Shopify stores: hits `/products/{handle}.js` for structured price+variants+subscription pricing; picks the correct variant from the URL. Generic: JSON-LD → og:tags → HTML. Per-unit price auto-computed from pack size (e.g. "24-pack: £46.99 → £1.96/unit"). Subscription per-unit (via `selling_plan_allocations`). Real `aggregateRating` where published (e.g. Allbirds: 4.6★ / 801 reviews). Discovers Trustpilot link. Honest block detection for Cloudflare/Imperva/Incapsula/PerimeterX (no fake data when blocked). Fetched data shown with live green dot + pulsing badge; sample data shown separately.

**9. Competitor discovery + curation**
"Discover competitors" button → AI suggests product-level (not brand-level) competitors. Keep/remove each. Removed ones excluded from future discovery (trains the system). Manual add (name + URL). All AI-discovered labelled **"Unverified suggestion"** until confirmed by fetch/user.

**10. Per-competitor live intel**
Pack options table (all variants, per-unit, subscription price, "vs you" comparison using your workspace unit price). Live fields: price, per-unit, variants, real rating/reviews where published. Sample fields (est monthly units/revenue, trend, sentiment) only shown in DEMO_MODE.

**11. Competitor Analysis — scores, gaps, strategy**
- **Listing quality score** (0–100, formerly "SEO score"): length + attribute coverage + keywords + structure. Pure function, deterministic, tested.
- **AI-readiness score** (0–100, formerly "GEO/UK score"): UK spelling + £ pricing + UK terms + compliance mentions. Both labelled "internal quality signals, not rankings."
- Gaps vs competitors; prioritised optimisation steps; UK suggestions.
- **Discover Market Gaps**, **Mine Competitor Weaknesses**, **Evaluate Pricing Strategy** — three AI strategic lenses.
- Market keyword table (illustrative/AI-generated, labelled — hidden when `DEMO_MODE=false`).

**12. UK Compliance (sample table, pending solicitor review)**
10–15 sample entries across 6 categories (Electronics, Beauty, Toys, Apparel, Food, Home), each labelled "pending solicitor review." Missing-cert detection. VAT via rule-library (see below).

**13. VAT rule-library (pure evaluator, all draft)**
`rules/uk/vat.yaml`: 3 draft entries (UK-established / overseas-no-establishment / marketplace-deemed-supplier). Pure evaluator `vat_rules.evaluate_vat()` — no LLM. All entries marked `draft` / "Pending accountant or solicitor review." Shown in UI with that badge. 6 unit tests.

**14. GEO / AI-visibility measurement** ← NEW
`geo_service.py` + `GeoPanel` component on Competitor Analysis.
- Generates **6 varied buyer queries** from the listing (generic, problem-led, price-led, seasonal, feature-led — not just one query style).
- Runs each through the AI and records all recommended products/brands.
- Aggregates: top recommended products (by count across queries + best rank).
- Detects whether the seller's brand/product appears → **share of recommendation %**.
- Stores every run as a time series. On re-measure, shows **▲▼ change vs last run** (like a stock price).
- Sparkline of share-over-time. Per-query: "you appear (#rank)" or "not recommended."
- Honestly labelled: **"Measured across AI model responses — not live search-engine rankings."**
- Search-provider seam ready: when a real search API key is configured, runs replace AI responses with live results.

**15. DEMO_MODE flag (default OFF)**
`DEMO_MODE=false` by default. When off: fabricated competitor estimates (sales/revenue/trends/sentiment/market-keyword-table) are **hidden** and replaced by honest "requires licensed data" messages. Real fetched fields always show. When on: sample data returns with a watermark. 3 unit tests.

**16. Publish to Amazon (demo flow, all infrastructure built)**
Full UI flow: Connect Amazon account → required-fields form (product type, barcode/GTIN, price, quantity) → validation (tells you exactly what's missing) → Publish button → result (mock ASIN in demo) → publish history table. All built behind a `publisher.py` seam. `live_enabled()` checks for `AMZ_SPAPI_*` env vars — false now, flips to real when set. `_publish_amazon_live()` is the stub for the real Listings Items API call. Demo labelled throughout.

**17. Competitor data model — corrected**
`licensed_data_provider.py` seam (disabled; requires key + explicit licence acknowledgement). Data sources explicitly separated: `public_fetch` (real) / `competitor_estimate` (licensed, off) / `own_sales`. SP-API documented as own-data-only (not competitor data) in code + publisher.

**18. Versioned prompt registry**
All LLM prompts in `app/prompts/` with version constants. Generated outputs record `prompt_version`. Registry in `app/prompts/__init__.py`. Enables prompt A/B evaluation in Phase 2.

---

### 🟡 DEMO / SAMPLE (built, not real data)

- **Competitor estimated profiles** (monthly units, revenue, 12-week trend with surge reasons, sentiment breakdown, stock signal): AI-modelled sample data. Gated by `DEMO_MODE`. When off: hidden with honest empty state. Roadmap: Keepa (Amazon), eBay Marketplace Insights, Etsy tools.
- **Market keyword table**: illustrative AI-generated keywords. Gated by `DEMO_MODE`.
- **Amazon publishing**: demo mode — mock ASIN, no real SP-API call.

---

### 🔵 NOT YET BUILT (from upgrade spec)

From `.kiro/specs/phase-1-foundation/`:
- **Auth / multi-user**: no login yet. Single implicit user. Data model is workspace-scoped (user_id can be added to Workspace without touching child tables).
- **PostgreSQL + Alembic**: still SQLite + startup migrations. Schema is Postgres-ready (no SQLite-specific features).
- **Docker / docker-compose / RQ worker**: not yet.
- **LLM cost/token tracking table**: not yet.
- **Rate limiting**: not yet.
- **GitHub Actions CI**: not yet.
- **UK GDPR**: export/delete/consent endpoints not yet.
- **Phase 2 (Verified listings)**: Product Record model, evidence vault, rule engine evaluator, claim verification, vision audit — not yet.
- **Phase 3 (Outcome learning with marketplace data)**: SP-API sales pull, attribution — not yet (model + pure logic built, waiting for data).
- **Phase 5 (Multi-marketplace adapters)**: eBay/Etsy/Shopify publishing — not yet.

---

## Key .env Variables

```
ANTHROPIC_API_KEY=    # required (Claude)
GEMINI_API_KEY=       # optional fallback
OPENAI_API_KEY=       # optional
DEFAULT_PROVIDER=anthropic
ANTHROPIC_MODEL=claude-sonnet-4-5-20250929
DATABASE_URL=sqlite:///kleverklimb.db
DEMO_MODE=false       # set true to show sample competitor estimates with watermarks
SEARCH_API_KEY=       # optional: enables real search for competitor discovery
COMPETITOR_DATA_API_KEY=        # licensed data provider (Keepa etc.)
COMPETITOR_DATA_LICENCE_OK=     # must also be true to enable
AMZ_SPAPI_REFRESH_TOKEN=        # enables live Amazon publishing
AMZ_SPAPI_CLIENT_ID=
```

---

## Running

```bash
# Start both servers (two terminals):
./run_backend.sh    # FastAPI :8000, auto-reload
./run_frontend.sh   # React/Vite :5173

# Tests:
venv/bin/python -m pytest tests/ -q   # 16 tests, all pass

# Enable demo data (to see sample competitor estimates):
DEMO_MODE=true ./run_backend.sh
```

---

## API Surface (all under /api)

Meta: GET health, platforms, styles, budgets, countries, categories
Workspaces: POST/GET/PATCH/DELETE workspaces; POST categories
Listings: POST generate, GET list, GET single, PATCH publish-fields, POST edits, POST refine, POST outcomes, GET performance
Publishing: GET/POST connection/connect/disconnect; POST publish; GET history
Competitor analysis: POST analysis
Competitors: POST discover, GET list, POST add, PATCH status, GET profile, POST refetch
GEO: POST run, GET history

---

## What to build next (priority order per upgrade spec)

1. **Auth + multi-user** — login/register/JWT, user_id on Workspace, per-user isolation (Group 2 of Phase 1)
2. **Postgres + Alembic** — prod database + proper migrations (Group 3)
3. **Docker + worker + logging + CI** — production-shaped infrastructure (Group 4)
4. **UK GDPR** — export/delete/consent (Group 5)
5. **Phase 2 — Verified listings** — Product Record, evidence vault, rule engine, claim verification, vision audit
6. **Phase 3 — Outcome learning** — SP-API sales pull, attribution model
7. **Phase 5 — Multi-marketplace publishing** — eBay, Etsy, Shopify adapters
