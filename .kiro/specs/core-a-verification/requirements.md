# Part A — Evidence-linked Verification

## Goal
Every claim in a listing is checked against the seller's own evidence before
publishing. High-risk unsupported claims block the Publish button with a
plain-English reason.

## Data (A1)
- `product_records`: listing_id, category, materials, age_range, markings (JSON
  list), manufacturer_address_on_pack (bool), uk_responsible_person, notes.
- `evidence_documents`: workspace_id, listing_id, file_path, file_hash, doc_type
  (certificate|test_report|declaration_of_conformity|safety_report|specification|other),
  standard, issuer, issued_on, expires_on, scope, claim_types_supported (JSON list),
  confirmed (bool, default false), extracted_json, prompt_version.
- `listing_claims`: listing_id, listing_version, section, text, claim_type, risk
  (bool), status (supported|needs_confirmation|unsupported), evidence_id (FK nullable),
  match_reason, rewritten_text.
- `Listing` gains `listing_version` (int, default 1) and `evidence_grounded` (bool,
  default false — true when generated with listing_v2).

## Claim types
- **Risk types** (blocks publish when unsupported): certification, safety,
  health_or_cosmetic_effect, environmental.
- **Non-risk types**: age_suitability, material, performance, comparative.

## Evidence vault (A2)
- Upload PDF or image to `./data/evidence/` keyed by SHA-256 hash.
- Extract structured fields with `evidence_extract_v1` (PyMuPDF for PDF text;
  LLM vision for images; manual fallback).
- Extracted fields are editable. Document only counts as evidence after
  `confirmed = true` (seller clicks "Confirm details").
- Expired (expires_on < today) → not valid evidence.
- Expiring within 60 days → warning badge.

## Claims (A3)
1. Extract atomic claims with `claim_extract_v1` after every generate, refine, and
   manual edit. Stored per (listing_id, listing_version).
2. **Candidate selection (pure function)**: confirmed, unexpired evidence whose
   `claim_types_supported` contains the claim_type.
3. **LLM fit check** (`claim_match_v1`): returns `{supports: yes|no|partial,
   reason: str}`.
4. **Status resolver (pure function, never LLM)**:
   - candidates empty → `unsupported`
   - any candidate with supports=yes → `supported`
   - any candidate with supports=partial → `needs_confirmation`
   - else → `unsupported`
5. `blocks_publish = risk AND status != supported`.
6. Safe rewrite via `claim_rewrite_v1`. Seller can accept or undo.

## Grounded generation (A4)
- `listing_v2` prompt: states only certifications, safety, environmental, and
  health claims backed by confirmed evidence passed in the prompt. Sets
  `evidence_grounded = true`. Records `prompt_version = listing_v2`.

## Publish gating (A5)
- `publisher.publish()` checks `blocks_publish` claims for the listing_id before
  proceeding. Returns `{status: "blocked_by_claims", blocking: [...]}` if any exist.
- PublishPanel shows each blocking claim, its section, and a link to the Evidence
  tab to fix it.

## UI (A6)
- Inline highlights on title/bullets/description: green pill (supported), amber
  (needs_confirmation), red (unsupported + risk). Hover → tooltip with status,
  reason, evidence name.
- New **Evidence tab** on ListingDetail:
  - Summary bar: "N of M claims supported, K block publishing".
  - Claims table with actions (view evidence, trigger rewrite, accept rewrite).
  - Evidence cards with extracted fields + confirm button + expiry warning.
  - Upload area (PDF or image).

## Evaluation (A7)
- `tests/eval/claims_eval.jsonl`: ≥30 labelled examples (claim text, type,
  evidence list, expected status). Covers all 8 types, wrong standard, expired,
  partial scope.
- `scripts/eval_claims.py`: precision + recall per type + overall. Saves JSON to
  `./data/eval_results/` with prompt versions.
- `/rdmetrics` route: R&D metrics page showing latest eval results.
