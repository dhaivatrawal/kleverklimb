# KleverKlimb MVP — Design

## Architecture

```
┌─────────────────────────┐        HTTP/JSON        ┌──────────────────────────┐
│  React + Vite + TS       │  ───────────────────▶  │  FastAPI (api/)          │
│  (frontend/)             │                         │                          │
│  - Onboarding wizard     │  ◀───────────────────   │  - routers               │
│  - Listing AI            │                         │  - services              │
│  - Competitor Analysis   │                         │  - reuses app/ engine    │
│  - Chart.js dashboards   │                         │                          │
└─────────────────────────┘                         └────────────┬─────────────┘
                                                                  │
                                                     ┌────────────▼─────────────┐
                                                     │  app/ (existing engine)   │
                                                     │  ai_clients (Claude/Gemini)│
                                                     │  db models (SQLAlchemy)   │
                                                     │  visibility / gap / trend │
                                                     └────────────┬─────────────┘
                                                                  │
                                                          ┌───────▼───────┐
                                                          │  SQLite DB     │
                                                          └───────────────┘
```

- **Reuse, don't rewrite.** The FastAPI layer calls the existing `ai_clients.ask()`
  provider layer and extends the existing SQLAlchemy models. The current
  provider swapping (Claude default, Gemini fallback) stays as-is.
- **Layering:** routers (HTTP) → services (business logic + prompt building) →
  engine (`app/`) → DB. Keep prompt construction in services, not routers.

## Data model (extends existing `app/db.py`)

New tables (workspace-scoped so auth slots in later):

- **Workspace**: id, company_name, platform, country(UK), brand_name, website,
  usp, communication_style, budget_tier, target_audience, keywords(text),
  competitors(text), created_at
- **Category**: id, workspace_id(FK, nullable for global defaults), name
- **Listing**: id, workspace_id(FK), product_name, sku, marketplace, inputs(JSON),
  title, bullets(JSON), description, keyword_block, compliance_note, created_at
- **ListingSectionEdit**: id, listing_id(FK), workspace_id(FK), section, before,
  after, created_at  (feeds personalization Layer A)
- **ListingOutcome**: id, listing_id(FK), workspace_id(FK), units_sold, views,
  conversion_rate, period_label, recorded_at  (feeds personalization Layer B)
- **CompetitorAnalysis**: id, workspace_id(FK), your_text, competitor_texts(JSON),
  competitor_source(enum: pasted|ai_suggested|search_api), seo_score, geo_score,
  gaps(JSON), steps(JSON), projected_score, market_table(JSON), created_at

Existing tables (Seller/Product/VisibilityCheck/ListingEdit/GapDiagnostic) stay;
we bridge Workspace→Seller where the older engine functions expect a seller.

## Services

- **listing_service.generate_listing(workspace, inputs) -> ListingResult**
  Builds a structured prompt from workspace + inputs (+ learned-style prefix if
  5+ edits), calls the AI once asking for JSON with fields
  {title, bullets[], description, keywords, compliance_note}, parses defensively.
- **listing_service.record_edit(listing_id, section, before, after)** logs feedback.
- **analysis_service.analyze(workspace, your_text, competitor_texts?) -> AnalysisResult**
  - competitor sourcing: if `competitor_texts` given → source="pasted"; elif
    `search_provider.enabled()` → real search results; else → AI-suggested
    competitors + buyer search terms (source="ai_suggested").
  - SEO score: heuristic (length, keyword presence, attribute coverage, bullets).
  - GEO score: UK-localisation heuristic (UK spelling, £ pricing, UK terms,
    compliance mentions).
  - gaps: reuse `gap_diagnostic` style comparison via AI.
  - steps: prioritised, derived from missing attributes + low sub-scores.
  - projected_score: score after applying top fixes (bounded ≤ 95).
  - market_table: AI-generated illustrative top-keywords/attributes for the
    category/search (labelled illustrative).
  - compliance: from `uk_rules.get_compliance_flags` + VAT check + missing-cert
    detection (present in competitor text, absent in yours).
- **search_provider.py**: pluggable competitor discovery. `enabled()` returns
  True only if `SEARCH_API_KEY` set. `find_competitors(query)` returns results.
  Default (no key): raises NotConfigured so the service falls back to AI-suggested.
- **performance_service.py** (personalization Layer B):
  - `record_outcome(listing_id, units_sold, views, conversion, period)`.
  - `analyze_performance(workspace)`: splits the workspace's listings into
    higher/lower performers by outcome, finds keywords/attributes over-
    represented in winners, flags "missing spark" for underperformers. Returns
    "record outcomes to enable this" when no outcome data exists.
- **scoring.py**: pure functions for the heuristic scores (unit-testable, no AI,
  no network — this keeps the "honest score" logic transparent and fast).

## API surface (all under /api)

- `GET  /api/health`
- `GET  /api/meta/platforms` · `GET /api/meta/styles` · `GET /api/meta/budgets`
- `POST /api/workspaces` · `GET /api/workspaces` · `GET /api/workspaces/{id}`
- `POST /api/workspaces/{id}/categories`
- `POST /api/workspaces/{id}/listings`  (generate)
- `GET  /api/workspaces/{id}/listings`
- `POST /api/listings/{id}/edits`  (record section edit → personalization A)
- `POST /api/listings/{id}/outcomes`  (record sales/views → personalization B)
- `GET  /api/workspaces/{id}/performance`  (winners vs losers, missing spark)
- `POST /api/workspaces/{id}/analysis`  (competitor analysis + market table)

Responses are JSON; scores always carried with a `label` so the UI can show the
"internal heuristic" disclaimer.

## Frontend structure

```
frontend/
  src/
    api/client.ts          // typed fetch wrapper
    pages/
      Onboarding.tsx        // multi-step workspace wizard
      Dashboard.tsx         // pick Listing AI or Competitor Analysis
      ListingAI.tsx         // form + generated sections + per-section edit
      CompetitorAnalysis.tsx// inputs + charts + compliance table + steps
    components/
      charts/ScoreBar.tsx, CoverageChart.tsx (Chart.js)
      ComplianceTable.tsx, SectionEditor.tsx
    types.ts
```

- State kept simple (React state + a tiny context for current workspace). No
  Redux for MVP.
- Charts via `react-chartjs-2` + `chart.js`.

## Error handling
- AI failures return structured `{error}` per section; UI shows inline error and
  keeps partial results. Same graceful philosophy already in the engine.
- Scores never crash on empty input; they return 0 with an explanation.

## Testing
- `scoring.py` gets unit tests (pure functions, deterministic).
- One backend smoke test hitting /api/health and a mocked generate path.
- Manual end-to-end verification: onboarding → generate → analyse.

## Deployment note (later)
- SQLite for MVP; models avoid SQLite-only features so Postgres is a config swap.
- Backend and frontend run as two dev servers; a build step can serve the React
  bundle from FastAPI for a single deployable later.
