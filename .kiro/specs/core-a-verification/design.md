# Part A — Design

## Layer order
HTTP endpoints → evidence_service → pure functions (claim_logic.py) + prompts → DB

## Pure functions (app/claim_logic.py)
- `select_candidates(claim_type, evidence_docs) -> list[EvidenceDoc]`
  Deterministic: confirmed=true, expires_on > today (or null), claim_type in
  claim_types_supported.
- `resolve_status(llm_results: list[str]) -> Literal["supported","needs_confirmation","unsupported"]`
  "yes" in any → supported; "partial" in any → needs_confirmation; else unsupported.
- `blocks_publish(claim_type: str, status: str, risk_types: set) -> bool`
  Pure: claim_type in risk_types AND status != "supported".
- `expiry_warning(expires_on: date | None) -> Literal["ok","warn","expired"]`
  ok if >60d, warn if 1–60d, expired if ≤0d.
- `listing_version_bump(current: int) -> int` trivially current + 1.

## app/evidence_service.py
Single service used by all endpoints. Imports only from app.db, app.ai_clients,
app.claim_logic, and the prompts package.

Key functions:
- `upload_evidence(workspace_id, listing_id, file_bytes, filename) -> EvidenceDocument`
- `extract_fields(doc_id) -> dict`  (LLM call, updates extracted_json + prompt_version)
- `confirm_document(doc_id, fields: dict) -> EvidenceDocument`
- `extract_claims(listing_id) -> list[ListingClaim]`  (LLM call)
- `match_claims(listing_id) -> list[ListingClaim]`  (pure candidate selection + LLM fit check)
- `rewrite_claim(claim_id) -> str`  (LLM call, stores rewritten_text)
- `accept_rewrite(claim_id) -> None`  (applies rewritten_text to listing section)
- `blocking_claims(listing_id) -> list[ListingClaim]`  (pure, no LLM)

## Migrations (additive only)
`_run_lightweight_migrations()` extended to add:
- Tables: product_records, evidence_documents, listing_claims.
- Columns on listings: listing_version (INTEGER DEFAULT 1),
  evidence_grounded (INTEGER DEFAULT 0).

## Prompts (app/prompts/evidence.py)
- `EVIDENCE_EXTRACT_VERSION = "evidence_extract_v1"`
- `CLAIM_EXTRACT_VERSION = "claim_extract_v1"`
- `CLAIM_MATCH_VERSION = "claim_match_v1"`
- `CLAIM_REWRITE_VERSION = "claim_rewrite_v1"`
Four builder functions returning the prompt string.

## listing_v2 (app/prompts/listing.py)
`VERSION_V2 = "listing_v2"`. `build_v2(ws, inputs, style_prefix, evidence_summary)`.
Evidence summary injected: only certifications, safety, environmental, and health
claims present in confirmed evidence are allowed to appear.

## Publish gating
`publisher.py publish()`: before demo/live call, call `evidence_service.blocking_claims(listing_id)`.
If non-empty, return `{status:"blocked_by_claims", blocking:[{claim_id, text, claim_type, section}]}`.
PublishPanel renders these with a link to `?tab=evidence`.

## Frontend additions (reuse existing styles)
- `ListingDetail`: add tab bar (Listing | Evidence). Controlled by `?tab=` query param.
- `EvidenceTab` component (new): summary bar, claims table, evidence cards, upload.
- `ClaimBadge` component (new): coloured pill overlay on claim text spans.
- `ListingSections` receives `claims` prop; wraps matched text in `<ClaimBadge>`.
- `/rdmetrics` page reads `GET /api/rdmetrics` → renders latest eval JSON.

## File layout (new files only)
```
app/claim_logic.py          pure functions
app/evidence_service.py     service layer
app/prompts/evidence.py     versioned prompts
frontend/src/components/EvidenceTab.tsx
frontend/src/components/ClaimBadge.tsx
frontend/src/pages/RdMetrics.tsx
tests/test_claim_logic.py
tests/eval/claims_eval.jsonl
scripts/eval_claims.py
data/evidence/              (created at runtime)
data/eval_results/          (created at runtime)
```
