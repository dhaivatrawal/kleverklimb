# Phase 1 — Foundation & Corrections — Design

How each requirement is implemented, with the least disruption to working
features. Ordered to de-risk: corrections first (they're contained), then the
heavier infra.

## A. Auth & multi-user

**Models (new):**
- `User`: id, email (unique), password_hash, is_verified, created_at.
- `Session` (if not JWT): id, user_id, token_hash, expires_at. (Prefer JWT in an
  httpOnly cookie to avoid a session table; keep a `password_reset_tokens` table.)
- `Consent`: id, user_id, kind, version, granted(bool), created_at.
- Add `user_id` (FK) to `Workspace`.

**Auth layer:**
- `app/auth.py`: password hashing (passlib/argon2), JWT encode/decode, FastAPI
  dependency `current_user()` that reads the cookie/Authorization header.
- Password reset + email verification tokens signed/expiring.
- `app/email_provider.py` seam: `send(to, subject, body)`. DEMO logs the link;
  real provider (SES/Postmark) behind `EMAIL_PROVIDER` env.

**Isolation:** a dependency `owned_workspace(workspace_id, user=Depends(current_user))`
that loads the workspace and 404s if `workspace.user_id != user.id`. Every
workspace-scoped route uses it. Competitor/listing routes resolve ownership via
their workspace.

**Frontend:** login/register/verify/reset pages; auth context storing the
session; API client sends credentials; 401 → redirect to login. Existing
`WorkspaceContext` gains an auth gate.

## B. PostgreSQL + Alembic

- `DATABASE_URL` already drives the engine. Default dev → Postgres via
  docker-compose; tests use SQLite in-memory.
- Add Alembic: `alembic/` with env wired to `settings.DATABASE_URL` and
  `Base.metadata`. Generate an initial migration capturing the current schema +
  Phase 1 additions. Remove `_run_lightweight_migrations()` once Alembic owns it.
- Credential encryption: `app/crypto.py` (Fernet, key from `APP_ENCRYPTION_KEY`).
  `PublishConnection.refresh_token` stored encrypted; helpers encrypt/decrypt.

## C. Deployment & ops

- `Dockerfile` (API), `frontend/Dockerfile` (build → static), `docker-compose.yml`
  (api, worker, postgres, frontend/nginx).
- Worker: **RQ** (simpler than Celery) + Redis service. Job wrappers in
  `app/jobs.py` (fetch, audit, monitor, snapshot). Endpoints enqueue where async.
- Logging: `app/logging_config.py` structured JSON logs; request id middleware.
- Error hook: `app/errors.py` with a Sentry-style seam (no-op unless `SENTRY_DSN`).
- `LLMUsage` table: workspace_id, provider, model, prompt_version, input_tokens,
  output_tokens, cost_estimate, created_at. `ai_clients.ask` records usage.
- Rate limiting: `slowapi` (or a simple middleware) on `/refine`, `/listings`
  (generate), `/analysis`, `/competitors/*`, fetch endpoints.
- CI: `.github/workflows/ci.yml` — pytest + `tsc -b` + `npm run build`.

## D. UK GDPR

- `GET /api/me/export` → JSON of the user's workspaces, listings, edits, outcomes,
  competitors, analyses. Enqueue for large accounts.
- `DELETE /api/me` → hard-delete user + all owned data (reuse cascade logic).
- `Consent` records written at register + a settings toggle for cross-seller
  learning opt-in. Workspace gets `data_retention_days` + privacy settings.

## E. Remove fabricated data by default

- `settings.DEMO_MODE` (env `DEMO_MODE`, default `false`).
- `competitor_service.competitor_profile()` and `analyse()` split output into
  `real` fields (always shown) and `sample` fields (only when DEMO_MODE).
  Response gains `demo_mode: bool`. When off, sample keys are omitted and a
  `sample_unavailable: {reason}` message is returned instead.
- Frontend: when `demo_mode` false, render empty states ("Licensed competitor
  data required — not yet enabled") instead of sample charts/metrics. When true,
  a "Sample data" watermark badge sits on every sample element.
- Real fetched (public_fetch) fields are unaffected.

## F. Correct competitor data model

- Rename/clarify: `Competitor.est_metrics` keeps a clear internal structure with
  `source` per block: `public_fetch` (real), `competitor_estimate` (licensed,
  off), never labelled as own/Amazon data.
- New `data_sources` concept documented; `publisher.py` and docs corrected to say
  SP-API = own data only.
- `competitor_estimates` seam: `licensed_data_provider.py` with `enabled()` (false
  until keys) and a `licence_ok` note gate. Until enabled, no estimates in
  non-demo mode.
- Discovery: prefer `search_provider`; AI-suggested competitors flagged
  `verification: "unverified_suggestion"` until confirmed.

## G. VAT rule-library

- Fold VAT into the rule library (see H): entries `vat_uk_established`,
  `vat_overseas_no_establishment`, `vat_marketplace_deemed_supplier`, each
  `review_status: draft`, "Pending accountant or solicitor review".
- `check_vat_threshold` becomes a pure evaluator over
  (establishment_status, annual_sales) → applicable rule entries with status.
  No advice asserted; entries cite gov.uk and show draft status.

## H. Rule library groundwork (minimal for Phase 1) + score renames

- Phase 1 does the **VAT** slice of the rule library and the plumbing; the full
  category rule engine is Phase 2. Store VAT entries in `rules/uk/vat.yaml`,
  loaded into a `Rule` table (or read at startup) with review_status.
- Score renames (pure, low-risk): in `scoring.py` keep function internals; add
  public names — `listing_quality_score` (was seo_score) and `ai_readiness_score`
  (was geo_score) — keep old names as thin aliases to avoid breakage, update
  services + API response keys + frontend labels + disclaimers.

## Testing
- Auth isolation tests (cross-user access denied).
- Pure-function tests: VAT evaluator, score functions (renamed).
- DEMO_MODE on/off response-shape tests (no sample keys when off).
- CI runs them.

## Sequencing (to keep app working)
1. Score renames + VAT evaluator + DEMO_MODE gating (contained, testable).
2. Auth + user_id + isolation (touches all routes; do carefully with tests).
3. Postgres + Alembic + crypto.
4. Docker + worker + logging + rate limit + usage table + CI.
5. GDPR endpoints + consent.
Run existing flows after each sub-step.
