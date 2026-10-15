# Phase 1 — Foundation & Corrections — Requirements

Derived from `KLEVERKLIMB_KIRO_UPGRADE_PROMPT.md` §2. This phase makes the app
multi-user, production-shaped, GDPR-aware, and — critically — **removes fabricated
data from the default experience** and corrects factual errors (competitor data
model, VAT logic, misleading score names).

## Global rules (apply to every requirement)
- Do not break existing working features (generation, refine, style learning,
  public fetch, scoring, publishing flow).
- Keep the seam pattern; every external dependency stays behind an interface with
  an `enabled` flag.
- Keep honesty labels (LIVE / DEMO / ROADMAP) in code, API responses, and UI.
- Never fabricate data shown to users.
- Legal/tax content is never LLM-generated; it comes from the versioned rule
  library with a review status.
- British English; GBP.
- Deterministic logic = pure functions with unit tests.
- Every LLM prompt versioned in `app/prompts/`, version stored with each output.

## 1. Authentication & multi-user

**Story:** As a seller, I sign in so my workspaces and data are private to me.

- WHEN a user registers with email + password THEN the system SHALL create a user
  with a securely hashed password (bcrypt/argon2) and send an email verification
  (email provider behind a seam; DEMO logs the link when no provider configured).
- WHEN a user logs in THEN the system SHALL issue a session (JWT or secure
  httpOnly cookie) and subsequent requests SHALL be authenticated.
- WHEN any workspace-scoped endpoint is called THEN the system SHALL enforce that
  the workspace belongs to the authenticated user, returning 403/404 otherwise.
- WHEN `Workspace` is created THEN it SHALL carry `user_id`.
- The system SHALL support password reset via emailed token.
- Tests SHALL prove one user cannot read/modify another user's workspace,
  listing, competitor, or publish data.

## 2. Database & migrations

- The system SHALL use PostgreSQL in non-test environments; SQLite only for local
  tests.
- The system SHALL manage schema with Alembic migrations; the ad-hoc
  startup-migration function SHALL be removed once Alembic covers the schema.
- Marketplace refresh tokens and any stored credentials SHALL be encrypted at
  rest (symmetric key from env/secrets).

## 3. Deployment & operations

- The repo SHALL provide a Dockerfile and docker-compose (API, frontend build,
  Postgres, background worker).
- A background job queue (RQ or Celery) SHALL exist for fetches, audits,
  monitoring, and scheduled jobs.
- The system SHALL emit structured logs, expose health checks, and provide an
  error-tracking hook.
- The system SHALL record per-workspace LLM cost/token usage in a table.
- AI and fetch endpoints SHALL be rate-limited.
- CI (GitHub Actions) SHALL run tests and type checks.

## 4. Data protection (UK GDPR)

- The system SHALL provide data-export and account-deletion endpoints for the
  authenticated user.
- The system SHALL record consent (what was agreed, version, timestamp),
  including a separate opt-in for anonymised cross-seller learning.
- Workspaces SHALL expose privacy/data-retention settings.

## 5. Remove fabricated data from default experience

- The system SHALL introduce a global `DEMO_MODE` flag, **off by default**.
- WHEN `DEMO_MODE` is off THEN competitor sample sales trends, surge markers with
  "plausible reasons", sample sentiment, and sample revenue/units estimates SHALL
  be hidden, replaced by an empty state explaining licensed data is required —
  never sample numbers.
- WHEN `DEMO_MODE` is on THEN every sample value SHALL carry a visible
  "Sample data" watermark/label.
- Real fetched fields (price, per-unit, variants, subscription, reviews via
  JSON-LD) are NOT sample and SHALL always show regardless of `DEMO_MODE`.

## 6. Correct the competitor data model

- Code, comments, UI copy, and docs SHALL state that Amazon SP-API returns the
  **seller's own** data only — it does NOT provide competitor sales.
- The schema SHALL split data sources explicitly:
  - `own_sales` (marketplace APIs with consent, or CSV upload),
  - `competitor_estimates` (licensed-provider seam, OFF until licensed),
  - `public_fetch` (existing live fetch).
- The licensed-provider seam SHALL carry a licence-check note: display in a SaaS
  product must be permitted by the provider's terms before enabling.
- Competitor discovery SHALL prefer the search-API seam; AI-suggested competitors
  SHALL be labelled "Unverified suggestion" until confirmed by search or user.

## 7. Fix VAT logic

- The single £90k threshold check SHALL be replaced by rule-library entries
  distinguishing at least: UK-established sellers (threshold applies),
  overseas sellers with no UK establishment (no threshold), and marketplace
  deemed-supplier situations.
- All entries SHALL be seeded as `draft` and marked "Pending accountant or
  solicitor review"; the UI SHALL show this status.

## 8. Rename misleading scores

- "GEO/UK score" SHALL be renamed "AI-readiness score"; "SEO score" SHALL be
  renamed "Listing quality score".
- Both SHALL state in the UI they are internal quality signals, not marketplace
  or AI-assistant rankings.

## Out of scope for Phase 1
- Verified-listings core (Product Record, evidence vault, rule engine evaluator,
  claim verification, vision audit) — that is Phase 2.
- Outcome learning beyond existing Layer A — Phase 3.
- AI-visibility measurement — Phase 4.
- Multi-marketplace adapters — Phase 5.
