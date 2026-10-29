# KleverKlimb — Technical & Innovation Brief

> **Purpose of this document.** This is a factual, engineering-grounded brief of the
> KleverKlimb product, written to be handed to an AI assistant (Claude) or a human
> author as source material for an **Innovator Founder visa** report. Every feature,
> file, and number below reflects the actual codebase, not a marketing description.
> Where something is a demo/placeholder (e.g. live marketplace publishing), it is
> labelled as such so the report stays honest.

---

## 1. One-paragraph summary

KleverKlimb is a UK-focused e-commerce SaaS that helps online sellers write, verify,
and publish marketplace product listings that are **compliant and evidence-backed by
design**. It combines a conventional AI listing generator with two genuinely novel
R&D components: (A) an **evidence-linked claim-verification engine** that will not let
a seller publish an unverifiable safety/certification/health/environmental claim, with
the final decision made by deterministic, auditable logic rather than a language model;
and (B) a **cross-marketplace outcome-learning layer** that pools anonymised results
across opted-in sellers to learn what listing changes actually drive sales, forming a
data-network-effect "moat." A UK compliance-rules layer and an R&D rule-extraction
workflow (rules extracted from official UK government guidance and checked against their
source, with expert legal review added later) sit alongside these.

---

## 2. What problem it solves (business framing for the report)

UK marketplace sellers face two chronic problems:

1. **Compliance risk in copy.** It is easy to write "CE/UKCA certified", "hypoallergenic",
   "carbon neutral", or "suitable for ages 3+" without holding the evidence. Under UK
   consumer-protection and product-safety rules this is a real liability. Existing AI
   copy tools happily generate such claims with no verification.
2. **No feedback loop.** Sellers rewrite listings constantly but never learn which
   changes actually moved sales, and no single seller has enough data to know.

KleverKlimb addresses (1) with a verification engine that gates publishing on real
uploaded evidence, and (2) with a pooled learning layer that turns many sellers'
small datasets into reliable, privacy-preserving guidance.

**Why this matters for innovation criteria:** the two R&D components are not thin wrappers
around an LLM. They are deterministic systems *around* the LLM — one for safety/legal
defensibility, one for a privacy-respecting data moat — and both are independently
measurable and unit-tested.

---

## 3. Technology stack

| Layer | Technology | Where |
|---|---|---|
| Backend API | Python, FastAPI | `api/main.py` |
| Service layer | Plain Python modules | `app/*.py` |
| Pure logic (no I/O) | Python, fully unit-tested | `app/claim_logic.py`, `app/attribution.py`, `app/change_features.py`, `app/vat_rules.py` |
| Database | SQLite via SQLAlchemy ORM | `app/db.py` (DB file `kleverklimb.db`) |
| AI provider abstraction | HTTP/SDK clients for 4 providers | `app/ai_clients.py` |
| Prompt registry (versioned) | Python modules per prompt | `app/prompts/` |
| Frontend | React + Vite + TypeScript (SPA) | `frontend/src/` |
| Typed API client | Single fetch wrapper | `frontend/src/api/client.ts` |
| Evaluation harness | Python scripts + JSON result store | `scripts/eval_claims.py`, `scripts/eval_learning.py`, `data/eval_results/` |
| Tests | pytest (~70 tests) | `tests/` |

**Design principle used throughout:** endpoints are thin and delegate to a service; each
service calls *pure* decision functions and *versioned* prompts; only services touch the
database and the LLM. This keeps every consequential decision deterministic and testable.

**Request flow (listing generation example):**
React `ListingWizard` → `POST /api/workspaces/{id}/listings` (`api/main.py`) →
`listing_service.generate_listing()` → builds a versioned prompt + calls
`ai_clients.ask(default_provider(), prompt)` → parses/persists a `Listing` row →
triggers Part A claim extraction and Part B version snapshot in the background → returns
JSON to the client.

---

## 4. AI provider layer (`app/ai_clients.py`)

- Supports **four** providers behind one interface: **Anthropic (Claude)**, **Google
  Gemini**, **OpenAI**, and **Perplexity**. Each is a function `ask_<provider>(prompt) -> str`
  registered in a `PROVIDERS` map.
- `is_configured(provider)` and `configured_providers()` detect which API keys are set.
  `default_provider()` returns the configured `DEFAULT_PROVIDER` if usable, else the first
  available provider, so the whole engine runs with **any single key**. Swapping the model
  is a config change, not a code change.
- Claude and Gemini clients implement **retry/back-off** honouring `retry-after` /
  `retryDelay` on 429/5xx responses.
- **Prompt versioning:** `app/prompts/` is a registry where each prompt exposes a `VERSION`
  constant (e.g. `listing_v1`, `listing_v2`, `listing_v3`, `evidence_extract_v1`,
  `claim_extract_v1`, `claim_match_v1`, `claim_rewrite_v1`, `geo_queries_v1`, etc.). Stored
  outputs record which prompt version produced them, and evaluation result files embed the
  full version map, so any result is traceable to the exact prompts behind it.

---

## 5. Core features

### 5.1 Listing generation (and evidence-grounded generation)
- **Service:** `app/listing_service.py`; **prompts:** `app/prompts/listing.py` (`build`=v1,
  `build_v2`=grounded, `build_v3`=grounded + learned patterns), `refine.py`, `style.py`.
- **Endpoints:** `POST /api/workspaces/{id}/listings`, `POST /api/listings/{id}/generate-grounded`,
  `POST /api/listings/{id}/refine`, `POST /api/listings/{id}/edits`.
- **Tables:** `Listing`, `ListingSectionEdit`, `ListingVersion`.
- **Behaviour:** generates title, bullets, description, keyword block, and a UK compliance
  note. The **grounded** mode (`listing_v2`) injects a strict rule that the model may only
  state certification/safety/environmental/health claims that appear in the seller's
  **confirmed, unexpired evidence** — otherwise it must omit them. `listing_v3` adds a
  "what has worked" block from the Part B learning layer. It uses UK spelling and £ pricing.
- **Personalisation (Layer A):** when a seller edits generated text, the before/after is
  stored (`ListingSectionEdit`) and summarised into a learned style that prefixes future
  prompts.

### 5.2 Evidence-linked claim verification — **R&D Innovation A**
- **Services/logic:** `app/evidence_service.py` (orchestration + all LLM calls) and
  `app/claim_logic.py` (**pure, deterministic** status and gating). **Prompts:** `app/prompts/evidence.py`.
- **Endpoints:** evidence upload, async field extraction, confirm, list, claim extract,
  claim match, claims summary, safe rewrite, accept rewrite (all under `/api/.../evidence`,
  `/api/.../claims`, `/api/claims/...`).
- **Tables:** `EvidenceDocument` (file hash, type, standard, issuer, issue/expiry dates,
  scope, `claim_types_supported`, `confirmed`, `extracted_json`), `ListingClaim` (section,
  text, `claim_type`, `risk`, `status`, `evidence_id`, `match_reason`, `rewritten_text`),
  `ProductRecord`.
- **Pipeline:** upload a certificate/report (stored by SHA-256 hash) → AI **extracts
  fields** (`evidence_extract_v1`) → seller **confirms** (only confirmed + unexpired docs
  count) → AI **extracts atomic claims** from the listing, typed as one of *certification,
  safety, age_suitability, material, environmental, health_or_cosmetic_effect, performance,
  comparative* → **match** each claim against evidence → **publish gate**.

**The key engineering point (make this prominent in the report).** The language model is
confined to two narrow, auditable jobs: pulling fields out of a document, and giving a
per-document **yes / no / partial** fit vote with a one-line reason. It **never** decides a
claim's final status or whether publishing is blocked. Those decisions are **pure functions**
in `app/claim_logic.py`:
- `select_candidates(...)` — deterministically keeps only confirmed, unexpired documents
  whose supported types include the claim type (so an expired or unconfirmed certificate is
  filtered out *before* the model ever votes).
- `resolve_status(...)` — any `yes` → **supported**; else any `partial` → **needs_confirmation**;
  else **unsupported**.
- `blocks_publish(claim_type, status)` — `True` only when the claim is a *risk* type
  (certification, safety, health_or_cosmetic_effect, environmental) **and** its status is not
  `supported`. This single pure function is the publish gate, called by `publisher.publish`
  before any submission.

So the gate is deterministic and defensible: unverifiable risk claims cannot be published,
regardless of what the model says. The system also offers an AI "safe rewrite" of an
unsupported claim, which, when accepted, is applied to the listing and marked
`needs_confirmation` (never auto-"supported").

### 5.3 Cross-marketplace outcome learning — **R&D Innovation B**
- **Services/logic:** `app/learning_service.py` (orchestration/DB) + pure modules
  `app/attribution.py` and `app/change_features.py`. (`app/performance_service.py` holds a
  simpler single-seller "winners vs losers / missing spark" analysis.)
- **Endpoints:** outcome recording (manual + CSV import/preview), `whats-working`,
  `patterns`, pooling opt-in, `why-this-listing`, listing `versions`.
- **Tables:** `ListingVersion` (per-write snapshot with categorical `change_features`),
  `ListingOutcome` (units, revenue, sessions, marketplace, period, source — never fabricated),
  `Workspace.pooling_opt_in`.
- **Mechanism:**
  1. Every listing write snapshots a `ListingVersion`; a pure diff
     (`change_features.extract_features`) reduces the change to categorical features such as
     `benefit_led_title`, `size_guide_in_top_bullets`, `gift_messaging`, `price_in_title`,
     `claim_added:certification`, `bullet_count:5`.
  2. Sales are recorded (manual or CSV) and attributed to each change via a pure
     before/after window with seasonality normalisation (`attribution.per_seller_effect`),
     with a confidence label based on sample size.
  3. **Pooling (the moat):** effects are aggregated per *(category × marketplace × feature)*
     **only across sellers who opted in**, behind a hard **5-seller minimum** that hides any
     under-threshold data ("Hidden until 5 sellers contribute"). Individual seller data is
     never exposed.
  4. **Empirical-Bayes shrinkage** blends a seller's own effect with the category prior:
     `adjusted = (n·own + k·pool) / (n + k)`, where `k` is moment-matched from cross-seller
     variance (default 40, clamped to [5, 500]). Small sellers lean on the pool; large
     sellers trust their own data.
  5. The top learned patterns feed **back into generation** via `listing_v3`'s "what has
     worked" block — so the product improves as more sellers contribute. That feedback loop
     is the data-network-effect.
- All pooling/attribution math is **pure and unit-tested** in `app/attribution.py`.

### 5.4 Competitor discovery & analysis
- **Services:** `app/competitor_service.py`, `app/analysis_service.py`.
- **Tables:** `Competitor` (AI-discovered or user-added, kept/removed status, AI-estimated
  metrics clearly labelled), `CompetitorAnalysis` (SEO/GEO scores, gaps, next steps,
  projected score, keyword table).
- **Behaviour:** competitors are **AI-suggested, not scraped**; the seller curates them, and
  removals act as a feedback signal. Estimated competitor metrics are explicitly labelled as
  AI-modelled, not scraped facts.

### 5.5 GEO / AI-visibility measurement
- **Service:** `app/geo_service.py`; **prompts:** `app/prompts/geo.py`.
- **Table:** `GeoVisibilityRun` (buyer queries, per-query recommendations, whether the
  seller appeared and at what rank, share-of-recommendation, time series).
- **Behaviour:** generates realistic buyer queries, asks the AI what it recommends, and
  measures how often the seller's brand appears — a "stock-ticker" style trend over repeated
  runs. Scoped honestly as *visibility inside AI model responses*, not live search-engine
  rankings (with a seam to add a real search API later).

### 5.6 UK compliance-rules engine + R&D rule-extraction workflow
- **Where rules come from:** rules are **extracted from official UK government guidance
  documents** (GOV.UK, OPSS, CMA and similar) that we upload as PDFs. AI proposes candidate
  rules from those documents; the KleverKlimb team checks each rule against its source before
  release; **expert legal review is added later** once the business has revenue. We never say
  the AI is "trained" on documents, and we never claim rules are "100% accurate" or "legally
  verified".
- **Rules engine:** `app/uk_rules.py` is a deliberate static lookup table (category →
  advisory + authoritative source URL) across Electronics, Beauty & Health, Toys, Apparel,
  Food, Home & Kitchen, each with source provenance (title, issuing body, page, quote, dates).
  The AI never decides what applies — all decisions are deterministic. `app/vat_rules.py` is a
  pure, no-LLM VAT evaluator that reads rules from `rules/uk/vat.yaml`, distinguishes
  UK-established vs overseas vs marketplace-deemed-supplier cases, flags approaching the
  £90,000 threshold, and returns a "not tax advice" disclaimer.
- **Review model:** every rule carries a review status with four values:
  - `draft` — extracted by AI, not yet checked
  - `checked` — checked by the KleverKlimb team against the source document
  - `legal_reviewed` — reviewed by a legal professional (future; unused for now)
  - `retired`
  Only `checked` and `legal_reviewed` rules are shown to sellers; `draft` rules are visible
  only in the internal R&D area. Each check records `checked_by`, `checked_at` and an optional
  note. A rule **cannot be moved to `checked` without a source document (or URL) and a page
  number** — the UI explains why.
- **Source links:** each rule stores and shows its source document title, issuing body
  (e.g. OPSS, CMA, GOV.UK), official source URL, page number(s), a short quote (≤25 words),
  publication/version date, and the date we accessed/uploaded it — plus a link to view the
  uploaded PDF (opening at the right page with `#page=N` where supported).
- **R&D rule-extraction system:** `app/rd_service.py` manages:
  - `TrainingDocument` (the guidance library) — an official source document with provenance
    (issuing body, source URL, publication/access dates), a lifecycle timeline
    (uploaded → queued → extracted) and a review status.
  - `RuleProposal` — a candidate rule extracted from a source document, with full provenance
    and the review status above.
  - `RuleChange` — an append-only change history (who, when, what changed) for every rule.
  - A **"Run extraction" action records intent and a run id only — it does not execute an
    extraction job inside the web app.** The real extraction runs offline in R&D
    infrastructure that will sit behind separate authentication. This is a governance
    decision, not a limitation.
- **Seller-facing disclaimer (exact wording):** "Based on official UK government guidance.
  This is not legal advice. Check the requirements for your own products with your own
  solicitor." It appears on the compliance page, on rule results, and in the listing
  compliance note.
- **Frontend:** `ComplianceRules.tsx` (seller-facing advisories with a "Source" chip/drawer,
  status badges and the disclaimer) and `RdMetrics.tsx` (the internal R&D view: source
  documents with timelines, the rule-proposal table with the source shown side by side for
  comparison, "Mark as checked"/"Retire" controls, per-rule change history, and the
  model-evaluation metrics).

### 5.7 Publishing (Amazon SP-API — demo vs live seam)
- **Service:** `app/publisher.py`; **tables:** `PublishConnection`, `PublishRecord`.
- **Behaviour:** `publish()` first validates required Amazon fields (title, product type,
  barcode, price, quantity) → then runs the **Part A claim gate** (`blocking_claims`) → then
  either simulates an SP-API submission (demo mode, returns a mock ASIN with a clear "no real
  listing created" message) or calls the live path. The live Amazon SP-API call is a
  documented stub (`_publish_amazon_live`) that activates when real credentials are present —
  the data model and UI need no changes to go live. **Current status: demo mode.**

---

## 6. Data model (SQLAlchemy, `app/db.py`)

Grouped by purpose. Tables most relevant to the two innovations are flagged.

- **Workspace core:** `Workspace` (brand/platform/country/category/style/budget, unit price,
  `pooling_opt_in`), `WorkspaceCategory`, `Listing` (generated content + publish fields,
  `prompt_version`, `listing_version`, `evidence_grounded`).
- **Personalisation / learning (Innovation B):** `ListingSectionEdit` (learned style),
  **`ListingVersion`** (snapshot + `change_features`), **`ListingOutcome`** (recorded sales).
- **Evidence verification (Innovation A):** **`EvidenceDocument`**, **`ListingClaim`**,
  `ProductRecord`.
- **Compliance R&D:** `TrainingDocument` (guidance library), `RuleProposal` (both carry a
  review status: draft / checked / legal_reviewed / retired), and `RuleChange` (change history).
- **Publishing:** `PublishConnection`, `PublishRecord`.
- **Discovery / visibility:** `GeoVisibilityRun`, `Competitor`, `CompetitorAnalysis`.
- **Legacy visibility core:** `Seller`, `Product`, `VisibilityCheck`, `ListingEdit`, `GapDiagnostic`.

A hand-written idempotent migrator (`_run_lightweight_migrations`) adds new columns to
existing SQLite tables on startup, which is how both innovations were layered on without a
schema rewrite.

---

## 7. Evaluation & testing (hard numbers for the report)

- **Claim-verification accuracy — `scripts/eval_claims.py`.** Runs labelled examples from
  `tests/eval/claims_eval.jsonl` through the **pure** decision pipeline (the recorded LLM
  votes are replayed, so the measured number reflects the *decision logic*, not model
  randomness). Latest run (`data/eval_results/claims_20261008_122548.json`): **33 examples,
  0 errors, overall precision = recall = F1 = exact-match accuracy = 0.9697 (96.97%).**
  Per-type: certification, safety, environmental, material, age_suitability, comparative,
  performance all **1.0**; health_or_cosmetic_effect **0.875** (n=8). The one miss is a
  safety certificate that didn't explicitly cover a cosmetic effect (predicted *unsupported*,
  expected *needs_confirmation*) — a conservative error.
- **Learning-layer evaluation — `scripts/eval_learning.py`.** Compares own-data-only
  attribution against pooled empirical-Bayes estimates on synthetic sellers with planted
  ground-truth effects. Latest run (`learning_20261010_004117.json`): **150 rows, 25 pooled
  features, 28 comparisons; pooling lowered mean absolute error from 0.1049 to 0.0866
  (−0.0183) and raised correct-sign rate from 46.4% to 53.6%.** This demonstrates the pooling
  improves estimates, with an honest caveat that absolute accuracy on synthetic data is modest.
- **Unit tests:** ~**70 pytest tests** across `tests/` (`test_claim_logic.py`,
  `test_learning.py`, `test_scoring.py`, `test_vat_rules.py`, `test_demo_mode.py`, plus the
  eval set). The pure decision functions for both innovations are directly covered.
- **Result file format** (for anyone reproducing): JSON with `generated_at`, `eval_file`,
  `prompt_versions`, `n_examples`, `n_errors`, `overall`, `by_type`, and `per_example`.

---

## 8. The two R&D innovations — why they are non-trivial (visa angle)

**Innovation A — deterministic, evidence-grounded claim verification.** The novelty is the
strict separation of model judgment from consequential decisions. The LLM only extracts
fields and casts a per-document yes/no/partial vote; eligibility, status, and the publish
gate are pure, unit-tested functions (`app/claim_logic.py`). This makes compliance decisions
*deterministic, reproducible, and auditable* — a hard requirement in a UK legal/safety
context and something generic AI copy tools do not do. It is independently measured at
**96.97%** on a labelled set, and the measurement is itself deterministic.

**Innovation B — privacy-preserving cross-seller outcome pooling (the moat).** The novelty
is turning many sellers' individually-too-small datasets into reliable guidance via
empirical-Bayes shrinkage, behind a 5-seller anonymity threshold and an explicit opt-in, then
feeding the learned patterns back into generation. No single seller could derive these
signals alone; the system gets better as adoption grows, which is a defensible
data-network-effect. The schema was designed up front to support this ("the moat" is called
out in the data-model documentation).

Both are backed by design specifications in `.kiro/specs/core-a-verification/` and
`.kiro/specs/core-b-learning/` (requirements, design, and task breakdowns), demonstrating a
structured R&D process rather than ad-hoc building.

---

## 9. Honest status & roadmap (so the report doesn't overstate)

- **Live now (local/demo environment):** full listing generation, evidence upload + claim
  verification + publish gating, outcome recording + learning, competitor analysis, GEO
  visibility, compliance advisories, the R&D rule-extraction UI with team checking against
  source documents, and demo-mode Amazon publishing.
- **Deliberately placeholder:** rule extraction is queued-only (real extraction runs offline
  behind separate R&D auth); expert legal review of rules is added later once there is
  revenue; live Amazon SP-API publishing is a credential-gated stub; the R&D area will later
  sit behind its own authentication.
- **Pre-production gaps to be candid about:** no end-user authentication yet (all data is
  workspace-scoped so auth drops in cleanly), SQLite rather than a managed Postgres,
  single-node deployment, and GDPR/data-processing documentation still to be formalised.
  Compliance rules are shown to sellers only once they are `checked` against their official
  source (or `legal_reviewed`), and every rule carries a "not legal advice" disclaimer.

---

## 10. Suggested report structure (optional, for Claude)

1. Executive summary (use §1–§2).
2. The problem and market (expand §2 with UK consumer-protection / product-safety context).
3. The solution and how it works (use §3–§5, keep the LLM-vs-pure-logic distinction central).
4. Innovation statement (use §8 — this is the core of the Innovator Founder "innovation" criterion).
5. Evidence of viability/scalability (use §7 numbers, the moat argument in §8.B, and the
   provider-agnostic/clean-architecture points in §3–§4).
6. Technical credibility appendix (use §6 data model, §7 testing, and the file references
   throughout).
7. Roadmap and honest status (use §9) — assessors value candour about what is demo vs live.
