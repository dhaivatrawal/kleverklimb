# Phase 1 — Foundation & Corrections — Tasks

Ordered to de-risk (contained corrections first, heavy infra last). Run existing
flows (generate, refine, fetch, analyse, publish) after each group.

## Group 1 — Corrections (contained, high-value, low-risk)
- [ ] 1.1 `app/prompts/` package: move inline LLM prompts here as versioned
      templates (e.g. `listing_v1`, `refine_v1`, `analysis_v1`, `discover_v1`,
      `competitor_profile_v1`); each output records its prompt version.
- [ ] 1.2 Rename scores in `scoring.py`: add `listing_quality_score` +
      `ai_readiness_score` (aliases to existing), update services + API keys +
      frontend labels + disclaimers ("internal quality signal, not a ranking").
      Unit tests.
- [ ] 1.3 VAT: add `rules/uk/vat.yaml` (3 draft entries), a pure evaluator, and
      replace `check_vat_threshold`. Show draft/"pending review" status in API+UI.
      Unit tests.
- [ ] 1.4 `DEMO_MODE` flag (default off). Gate sample competitor fields in
      `competitor_service`/`analysis_service`; return empty-state reason when off.
      Frontend empty states + "Sample data" watermark when on. Tests for response
      shape.
- [ ] 1.5 Correct competitor data model: split sources
      (`public_fetch`/`competitor_estimate`); `licensed_data_provider.py` seam
      (disabled + licence note); AI-suggested competitors = "unverified
      suggestion"; fix SP-API "own data only" copy in code/docs/UI.

## Group 2 — Auth & multi-user
- [ ] 2.1 `User`, `Consent`, `password_reset_tokens` models; add `user_id` to
      `Workspace`.
- [ ] 2.2 `app/auth.py` (hashing, JWT cookie, `current_user`); `email_provider.py`
      seam (DEMO logs link).
- [ ] 2.3 Register / login / logout / verify / reset endpoints.
- [ ] 2.4 `owned_workspace` dependency; apply auth + ownership to ALL
      workspace/listing/competitor/publish routes.
- [ ] 2.5 Frontend: auth pages + context + guarded routes; API sends credentials;
      401 → login.
- [ ] 2.6 Cross-user isolation tests.

## Group 3 — Postgres, Alembic, crypto
- [ ] 3.1 Add Alembic; initial migration for full current schema + Phase 1 tables.
- [ ] 3.2 Remove `_run_lightweight_migrations`; switch dev to Postgres, tests to
      SQLite.
- [ ] 3.3 `app/crypto.py` (Fernet); encrypt `PublishConnection.refresh_token`.

## Group 4 — Deployment & ops
- [ ] 4.1 Dockerfile (API) + frontend Dockerfile + docker-compose (api, worker,
      postgres, redis, frontend).
- [ ] 4.2 RQ worker + `app/jobs.py`; enqueue fetch/audit/monitor/snapshot.
- [ ] 4.3 Structured logging + request-id middleware + health checks + error seam.
- [ ] 4.4 `LLMUsage` table; record usage in `ai_clients.ask`.
- [ ] 4.5 Rate limiting on AI/fetch endpoints.
- [ ] 4.6 GitHub Actions CI (pytest + tsc + build).

## Group 5 — UK GDPR
- [ ] 5.1 `GET /api/me/export` (full user data) — enqueue for large accounts.
- [ ] 5.2 `DELETE /api/me` (account + data deletion).
- [ ] 5.3 Consent records at register + cross-seller opt-in toggle; workspace
      privacy/retention settings.

## Phase-end
- [ ] 6.1 Run all existing flows; confirm nothing broke.
- [ ] 6.2 Confirm no sample data visible with DEMO_MODE off.
- [ ] 6.3 Summary to user: LIVE/DEMO/ROADMAP status + what to test.
- [ ] 6.4 (Docs regenerated at the very end of the whole upgrade, per prompt §7 —
      not per phase.)
