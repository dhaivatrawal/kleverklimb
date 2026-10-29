# KleverKlimb — Complete Technical Architecture

Companion to `KLEVERKLIMB_FEATURES.md`. This document details the **full tech
stack, database schema, self-learning model, complete API surface, all planned
API/data integrations, and non-functional design** (security, scalability,
deployment). Everything below reflects the actual codebase plus the designed
roadmap, with honest status labels: 🟢 LIVE · 🟡 DEMO · 🔵 ROADMAP.

---

## 1. Technology Stack (complete)

**Backend**
- Language/runtime: **Python 3.12**
- Web framework: **FastAPI** (async-capable, OpenAPI/Swagger auto-docs at `/docs`)
- ASGI server: **Uvicorn**
- ORM: **SQLAlchemy 2.x** (declarative models)
- Validation: **Pydantic v2** (request/response schemas)
- Data analysis: **pandas** (trend/aggregate computations)
- HTTP client: **requests** (public listing fetch, provider calls)

**AI layer**
- Default LLM: **Anthropic Claude** (`claude-sonnet-4-5`)
- Provider abstraction: swappable **Gemini / OpenAI / Perplexity** via one interface
- Retry/backoff with rate-limit (429) and server-error (5xx) handling

**Frontend**
- **React 18** + **Vite** + **TypeScript**
- Routing: **react-router-dom**
- Charts: **Chart.js** via **react-chartjs-2**
- Fonts: Inter + Sora; custom design system (no heavy UI library)

**Data**
- **SQLite** now (zero-config dev), schema written to be **PostgreSQL-ready**
  (no SQLite-only features; JSON columns portable)
- Lightweight idempotent migrations run on startup

**Dev/Ops**
- Two-process dev (`run_backend.sh` with `--reload`, `run_frontend.sh`)
- CORS restricted to the frontend origin
- Environment-based secrets via `.env` (no keys in code)

---

## 2. System Architecture

```
┌────────────────────────────┐     HTTPS/JSON     ┌───────────────────────────────┐
│ React + Vite + TS (SPA)    │  ───────────────►  │ FastAPI (api/main.py)          │
│ pages / components / api    │  ◄───────────────  │ routers → Pydantic validation  │
└────────────────────────────┘                    └───────────────┬───────────────┘
                                                                   │ calls
                                        ┌──────────────────────────▼──────────────────────────┐
                                        │ Service layer (app/*.py)                              │
                                        │ listing_service · analysis_service · competitor_service│
                                        │ performance_service · scoring · publisher              │
                                        └───────┬───────────────┬───────────────┬───────────────┘
                                                │               │               │
                                   ┌────────────▼───┐  ┌────────▼────────┐  ┌───▼──────────────┐
                                   │ ai_clients      │  │ page_fetcher     │  │ SQLAlchemy models │
                                   │ (LLM providers) │  │ search_provider  │  │ (app/db.py)       │
                                   └─────────────────┘  │ publisher (seams)│  └───┬──────────────┘
                                                        └──────────────────┘      │
                                                                          ┌───────▼───────┐
                                                                          │ SQLite/Postgres│
                                                                          └───────────────┘
```

**Layering:** routers (HTTP) → services (business logic + prompt building) →
engine (LLM/web/scoring) → ORM → DB. Prompt construction lives in services, never
in routers.

**Seam pattern (core design principle):** external dependencies that aren't
live-free yet are isolated behind interfaces with a `*_enabled()` / `data_source`
switch:
- `search_provider.enabled()` — real search API when `SEARCH_API_KEY` set.
- `publisher.live_enabled(marketplace)` — real SP-API when `AMZ_SPAPI_*` set.
- competitor estimates carry `data_source: "sample"` → flips to `"keepa"` etc.
This means going live = add credentials + implement one stubbed function; **no
re-architecture**.

---

## 3. Database Schema (complete — every table)

SQLAlchemy models in `app/db.py`. Workspace-scoped so multi-user auth attaches by
adding `user_id` to `Workspace` without touching child tables.

### Core SaaS tables

**`workspaces`** — one per brand/company context
| column | type | notes |
|---|---|---|
| id | int PK | |
| company_name | str | required |
| platform | str | amazon/etsy/ebay/shopify/... |
| country | str | default "United Kingdom" |
| brand_name | str | required |
| website | str | optional |
| usp | text | unique selling point |
| communication_style | str | benefit_driven/premium/... |
| budget_tier | str | budget/mid/premium |
| target_audience | str | |
| category | str | primary category |
| keywords | text | comma-separated |
| competitors | text | freeform |
| your_unit_price | float | for per-unit comparison |
| created_at | datetime | |

**`workspace_categories`** — custom categories a user adds
`id, workspace_id(FK), name`

**`listings`** — a generated listing + inputs + publish fields
| column | type | notes |
|---|---|---|
| id | int PK | |
| workspace_id | FK | |
| product_name, sku, marketplace | str | |
| inputs | JSON | raw form inputs (for regeneration) |
| title | text | |
| bullets | JSON | list[str] |
| description | text | |
| keyword_block | text | |
| compliance_note | text | |
| product_type | str | Amazon product type |
| barcode, barcode_type | str | GTIN/UPC/EAN + type |
| price_gbp | float | |
| quantity | int | |
| images | JSON | list[str] URLs |
| created_at | datetime | |

**`listing_section_edits`** — personalisation Layer A (edit/refine feedback)
`id, listing_id(FK), workspace_id(FK), section, before, after, instruction, created_at`

**`listing_outcomes`** — personalisation Layer B (recorded performance)
`id, listing_id(FK), workspace_id(FK), units_sold, views, conversion_rate, period_label, recorded_at`

**`competitors`** — discovered/added competitors, curated per workspace
`id, workspace_id(FK), name, product, marketplace, url, why_competes, source(ai_discovered|user_added), status(kept|removed), est_metrics(JSON), created_at`
- `est_metrics` JSON holds cached estimated profile + a `live` sub-object with
  real fetched fields (price, per_unit, variants, subscription, rating, reviews,
  trustpilot link) when a URL was fetched.

**`competitor_analyses`** — stored analysis runs
`id, workspace_id(FK), your_text, competitor_texts(JSON), competitor_source, seo_score, geo_score, gaps(JSON), steps(JSON), projected_score, market_table(JSON), created_at`

**`publish_connections`** — marketplace connections (demo now, OAuth later)
`id, workspace_id(FK), marketplace, seller_id, refresh_token, account_label, is_demo, connected_at`

**`publish_records`** — publish attempt history
`id, listing_id(FK), workspace_id(FK), marketplace, status, external_id, detail, is_demo, created_at`

### Compliance R&D tables (source-linked rule library)

Rules are **extracted from official UK government guidance documents** (GOV.UK,
OPSS, CMA and similar) uploaded as PDFs — we never "train" on them. AI proposes
candidate rules; the KleverKlimb team checks each against its source before
release; expert legal review is added later. All pass/fail decisions are
deterministic — the LLM only proposes text.

**`training_documents`** — the guidance library (official source documents)
`id, file_path, file_hash, original_filename, title, source_type(govuk_guidance|opss_guidance|cma_guidance|regulation|standard|other), issuing_body, jurisdiction, category, notes, source_url, published_date, accessed_date, status(uploaded|queued_for_extraction|extracted|superseded), uploaded_at, queued_at, extracted_at, extraction_run_id, review_status, reviewed_by, reviewed_at, review_note`

**`rule_proposals`** — candidate rules extracted from a source document
`id, category, rule_text, rationale, source_document_id(FK), source_title, issuing_body, source_url, source_page, source_quote(≤25 words), source_published_date, source_accessed_date, legal_basis, confidence, model_version, status, review_status, checked_by, checked_at, check_note, reviewed_by, reviewed_at, review_note, created_at`
- **Review status** (both tables): `draft` (extracted, not yet checked) →
  `checked` (team checked it against the source) → `legal_reviewed` (legal
  professional; future) · or `retired`. Legacy values migrate automatically:
  `approved→checked`, `pending_solicitor_review→draft`, `rejected→retired`.
- **Seller visibility:** only `checked` and `legal_reviewed` rules are shown to
  sellers; `draft` rules are visible only in the internal R&D area.
- **Check gate:** a rule cannot move to `checked`/`legal_reviewed` without a
  source document (or URL) **and** a page number; the API returns a clear error.
- **Source chip:** every seller-facing rule/advisory/compliance result shows a
  "Source" drawer (title, issuing body, URL, page, quote, dates) with "View
  document" (opens the PDF at `#page=N`) and "Open official source" buttons.

**`rule_changes`** — append-only change history for rules
`id, rule_id(FK), changed_by, change_type(status_change|edit|created), field, old_value, new_value, note, created_at`

**Seller-facing disclaimer (exact wording)** — shown on the compliance page, on
rule results and in the listing compliance note:
> Based on official UK government guidance. This is not legal advice. Check the
> requirements for your own products with your own solicitor.

### Legacy engine tables (original core, still present)
`sellers`, `products`, `visibility_checks`, `listing_edits`, `gap_diagnostics` —
the original visibility/gap engine; retained and bridgeable to workspaces.

---

## 4. Self-Learning Model (in depth)

KleverKlimb's learning is **two-layer**, per-seller, and designed to compound into
a data moat. It uses no bespoke ML model today — it is an **LLM-summarisation +
statistical-correlation** design that is cheap, explainable, and upgradeable to a
trained model later.

### Layer A — Style learning (🟢 LIVE)
**Data captured:** every manual edit and every AI refine writes a
`listing_section_edits` row with `section`, `before`, `after`, and the natural
language `instruction`.

**Mechanism:**
1. On each new generation/refine, `learned_style_prefix(workspace_id)` loads the
   last ~30 edits for the workspace.
2. If ≥ 5 edits exist, the LLM summarises them into 3–5 imperative style rules
   (tone, length, words/keywords repeatedly added/removed, recurring instructions).
3. That summary is **prepended to future prompts**, so output drifts toward what
   the seller keeps — without them re-configuring anything.

**Why it's a moat:** the more a seller uses it, the better their personalised
output — switching cost grows with accumulated edit history.

### Layer B — Performance learning (🔵 ROADMAP, real-when-fed)
**Data captured:** `listing_outcomes` (units sold, views, conversion, period) —
entered manually now, via marketplace APIs later. Never fabricated.

**Mechanism (`performance_service.analyze_performance`):**
1. Rank the workspace's listings by an outcome metric (units + conversion).
2. Split into higher vs lower performers.
3. Tokenise listing text; find keywords/attributes **over-represented in winners**.
4. For each underperformer, compute the **"missing spark"** — winning
   signals/attributes absent from it — and surface concrete suggestions.
5. Returns "record outcomes to enable this" until enough data exists.

### Layer C — Cross-seller category intelligence (🔵 ROADMAP)
`trend_aggregator` computes, across all sellers in a category (anonymised,
aggregate only), which keywords correlate with better outcomes — the
hardest-to-replicate dataset, growing with platform usage.

### Upgrade path
- Short term: keep LLM-summarisation + correlation (cheap, explainable).
- Later: train a lightweight per-category model on accumulated (edit, outcome)
  pairs; expose feature-importance for transparency.

---

## 5. Complete API Reference (current)

All under `/api`. JSON in/out. Auto-docs at `/docs`.

**Meta**
- `GET /health`
- `GET /meta/platforms` · `/meta/styles` · `/meta/budgets` · `/meta/countries` · `/meta/categories`

**Workspaces**
- `POST /workspaces` · `GET /workspaces` · `GET /workspaces/{id}`
- `PATCH /workspaces/{id}` (partial update, e.g. your_unit_price)
- `DELETE /workspaces/{id}` (cascades)
- `POST /workspaces/{id}/categories`

**Listings & generation**
- `POST /workspaces/{id}/listings` (generate)
- `GET /workspaces/{id}/listings`
- `GET /listings/{id}`
- `POST /listings/{id}/edits` (log edit → Layer A)
- `POST /listings/{id}/refine` (per-section AI refine)
- `POST /listings/{id}/outcomes` (record performance → Layer B)
- `GET /workspaces/{id}/performance`

**Competitor analysis & intelligence**
- `POST /workspaces/{id}/analysis` (scores, gaps, steps, market table, strategy)
- `POST /workspaces/{id}/competitors/discover`
- `GET /workspaces/{id}/competitors` (`?only_kept`)
- `POST /workspaces/{id}/competitors` (add by name/URL → live fetch)
- `PATCH /competitors/{id}` (keep/remove)
- `GET /competitors/{id}/profile` (estimated + live merged)
- `POST /competitors/{id}/refetch` (re-pull live listing)

**Publishing**
- `GET /workspaces/{id}/publish/connection`
- `POST /workspaces/{id}/publish/connect` · `/disconnect`
- `PATCH /listings/{id}/publish-fields`
- `POST /listings/{id}/publish`
- `GET /listings/{id}/publish-history`

---

## 6. External Integrations & Future API Upgrades (consolidated)

Each is isolated behind a seam; going live = add credentials + implement the stub.

| Integration | Purpose | Status | What it unlocks | Auth/cost |
|---|---|---|---|---|
| **Anthropic Claude** | Core LLM (generate/refine/analyse) | 🟢 LIVE | All AI features | API key (paid, low) |
| Gemini / OpenAI / Perplexity | LLM alternatives | 🟢 LIVE (swappable) | Redundancy, cost/quality choice | API key |
| **Public page fetch** | Real competitor name/price/variants/reviews | 🟢 LIVE | Live per-unit + subscription comparison | Free (best-effort) |
| **Search API** (SerpAPI/Serper/Bing) | Real competitor discovery from live results | 🔵 ROADMAP | Replace AI-suggested with live top results | Small free tier → paid |
| **Amazon SP-API** (Listings Items) | Direct publish + later fetch of own data | 🟡 DEMO built | One-click publish to Amazon | Seller acct + app approval |
| **Keepa** | Real Amazon price/BSR history + sales estimates | 🔵 ROADMAP | Replace sample estimates (Amazon) | Paid subscription/API |
| **Jungle Scout API** | Amazon sales estimates | 🔵 ROADMAP | Alternative/comparison estimates | Paid |
| **eBay Marketplace Insights** | eBay sold/price data | 🔵 ROADMAP | eBay real data + publishing | Developer acct |
| **Etsy Open API** | Etsy listing publish + data | 🔵 ROADMAP | Etsy publishing/data | Developer acct |
| **Shopify Admin API** | Publish to own Shopify store | 🔵 ROADMAP | DTC publishing | OAuth |
| **Trustpilot Business API** | Real brand review scores | 🔵 ROADMAP | Live review counts (currently link only) | Paid/authenticated |
| **Review apps** (Judge.me/Loox/Okendo/Yotpo) | Product review counts | 🔵 ROADMAP | Per-product reviews where store uses them | App API keys |

---

## 7. Non-Functional Design

**Security**
- Secrets via environment (`.env`), never committed; `.env` should be gitignored.
- CORS locked to the frontend origin.
- External content (fetched pages, LLM output) treated as untrusted; parsing is
  defensive; no code execution from fetched content.
- Publishing uses **official APIs / OAuth** (no credential scraping).
- PII: minimal; workspace-scoped; auth adds per-user isolation cleanly.

**Auth (🔵 ROADMAP):** no auth in MVP (single implicit user). Plan: add `user_id`
to `Workspace`, session/JWT auth, per-user data isolation — no downstream schema
change needed (that's why the model is workspace-scoped now).

**Scalability**
- Stateless API → horizontally scalable behind a load balancer.
- SQLite → **Postgres** is a connection-string change (schema is portable).
- LLM calls are the latency/cost centre → cache profiles (already done for
  competitor estimates), batch where possible, and use cheaper models per task.
- Heavy/long tasks (bulk fetch, scheduled snapshots) move to a background worker
  queue (e.g. Celery/RQ) at scale.

**Reliability**
- Graceful degradation everywhere: AI/network failures return structured errors,
  never crash a flow; partial output preserved.
- Retry/backoff on transient LLM errors.
- Idempotent startup migrations.

**Deployment (🔵 ROADMAP)**
- Containerise (Docker); serve React build from FastAPI or a CDN.
- Managed Postgres; secrets manager; HTTPS.
- Scheduled jobs (daily competitor snapshot) via cron/worker once hosted.

**Testing**
- Pure functions (`scoring.py`) are unit-testable and deterministic.
- Service layer testable with mocked LLM/provider seams.

---

## 8. Data Strategy (honest, staged)

1. **Now:** real for generation, refine, learning-A, public fetch, scoring,
   compliance flags. Sample/demo (labelled) for competitor estimates + publishing.
2. **Post-endorsement:** live Amazon SP-API publishing; Keepa/Jungle Scout replace
   sample estimates; search API for live discovery; auth/multi-user.
3. **Scale:** eBay/Etsy/Shopify publishing; forward-collected competitor history;
   proprietary per-category estimation model from accumulated data.

Every stage is additive behind existing seams — a deliberate de-risking strategy.
