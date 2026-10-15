# KleverKlimb MVP — Requirements

## Overview

KleverKlimb is a UK-focused SaaS product that helps e-commerce sellers write
better marketplace listings and understand how they compare to competitors.
This document defines the MVP scope: a working, demoable web application with
two core features (Listing AI and Competitor Analysis) built on top of the
existing Python engine.

**MVP constraints (agreed):**
- No authentication — a single implicit user. Data model is workspace-scoped
  so auth can be added later without a rewrite.
- UK is the only enabled country.
- Frontend: React + Vite + TypeScript. Backend: FastAPI (reuses the existing
  `app/` engine and the Claude/Gemini provider layer).

## Honesty boundaries (important for founder credibility)

These are deliberate scope decisions, not shortcuts. State them plainly in any
demo or investor material. Each is built with a clean seam so it becomes "real"
when a data source/key is added later — no UI or architecture rewrite needed.

1. **Competitors: user-pasted OR AI-suggested (not live search yet).**
   - If the user pastes competitor text, the app uses it directly.
   - If not, the AI suggests likely competitors and likely buyer search terms
     from model knowledge (e.g. "hiking shoes UK under £50"), clearly labelled
     "AI-suggested — not live search results".
   - A `search_provider` seam is built so a real search API (SerpAPI/Bing/Google)
     can be dropped in later to read actual top results. Until a key is set, the
     app uses the AI-suggested path.
2. **Market/ranking table = illustrative, AI-generated (not live ranks).**
   The app shows a "current top-listing patterns & keywords" table for the
   category/search, populated by the AI as representative data and clearly
   labelled illustrative. Same data-source seam: plug in real keyword/rank data
   later and the table fills with live values, UI unchanged.
3. **SEO/GEO score = internal heuristic quality score (0–100)**, clearly
   labelled, based on completeness, keyword coverage, and UK-localisation
   signals. Never presented as a live Amazon/Google rank.
4. **UK compliance = sample table (10–15 rows) with review status**, to be
   replaced by solicitor-authored content later.
5. **Sales-driven learning is real-when-fed.** The app never fabricates sales
   numbers. Text/edit learning works today; performance/sales correlation
   activates once the user records outcomes (manual entry now, marketplace API
   later).

## User Stories & Acceptance Criteria

### 1. Workspace onboarding

**Story:** As a seller, I create a workspace describing my company and brand so
the AI has consistent context for every listing and analysis.

Acceptance criteria (EARS):
- WHEN a user creates a workspace THEN the system SHALL persist: company name,
  platform, country (UK), product category, brand name, optional website,
  optional USP, communication style, budget tier, target audience, optional
  keywords, optional competitors.
- WHEN a user selects a platform THEN the system SHALL offer at least: Amazon,
  Etsy, eBay, Shopify, Shein, and "Other UK marketplace".
- WHEN a category is not in the list THEN the system SHALL allow adding a custom
  category that persists for that workspace.
- WHEN country selection is shown THEN the system SHALL enable only "United
  Kingdom" and disable others with a "coming soon" note.
- IF a required field is missing THEN the system SHALL block creation and show
  which field is missing.

### 2. Listing AI

**Story:** As a seller, I generate a complete marketplace listing from simple
inputs, informed by my workspace context.

Acceptance criteria:
- WHEN a user submits listing inputs (marketplace, what's special, who it's for,
  price tier, vibe, brand, SKU, optional search terms, optional safety/certs,
  optional images) THEN the system SHALL return a structured listing with:
  title, bullet points, long description, keyword/search-term block, and a
  UK-compliance note section.
- WHEN generating THEN the system SHALL incorporate workspace context
  (communication style, budget tier, target audience, USP, pasted competitors).
- WHEN a listing is generated THEN the system SHALL persist it linked to the
  workspace and product.
- WHEN a user edits any section and saves THEN the system SHALL log the
  before/after as feedback tied to the workspace.
- WHEN a user has logged 5+ edits THEN subsequent generations SHALL prepend a
  learned-style instruction derived from those edits (personalization loop).
- IF the AI provider fails THEN the system SHALL return a clear error per
  section without crashing, and preserve any partial output.

### 3. Competitor Analysis

**Story:** As a seller, I see how my listing compares to competitors (pasted or
AI-suggested), with scores, charts, a market keyword table, compliance, and
improvement steps.

Acceptance criteria:
- WHEN a user provides competitor text THEN the system SHALL use it directly.
- WHEN a user provides NO competitor text THEN the system SHALL ask the AI to
  suggest likely competitors and likely UK buyer search terms for the product,
  labelled "AI-suggested — not live search results".
- IF a `SEARCH_API_KEY` is configured THEN the system SHALL use the
  `search_provider` to fetch real top results instead of the AI-suggested path.
- WHEN analysis runs THEN the system SHALL return: an internal SEO score (0–100),
  an internal GEO/UK-localisation score (0–100), concrete gaps, and a prioritised
  list of optimisation steps.
- WHEN scores are shown THEN the UI SHALL label them as internal heuristic
  scores, not live marketplace ranks.
- WHEN analysis completes THEN the system SHALL provide chart-ready data: score
  breakdown (bar), your-vs-competitor coverage (grouped), projected-score-
  after-fixes value.
- WHEN analysis completes THEN the system SHALL return a "market keyword /
  top-listing patterns" table (illustrative, AI-generated, clearly labelled)
  showing common keywords and attributes of currently strong listings for that
  category/search.
- WHEN a category has UK compliance entries THEN the system SHALL show the
  sample compliance table (10–15 rows) with each entry's review status, plus
  VAT-threshold guidance.
- WHEN certifications/warnings appear in competitor text but not the user's
  THEN the system SHALL flag them as potentially missing.
- WHEN analysis completes THEN the system SHALL include UK-differentiation
  suggestions.

### 4. Personalization / self-learning engine

**Story:** As a returning user, the system learns from my listings, my edits, and
(when I record them) my sales outcomes — so outputs get more personalised and
steer toward what actually works for me.

Layer A — text & edit learning (works today):
- WHEN edits are logged THEN the system SHALL store before/after text per
  workspace and section.
- WHEN 5+ edits exist THEN the system SHALL summarise the pattern via the AI
  (tone, length, recurring added/removed words and keywords) and reuse it as a
  prompt prefix on future generations.
- WHEN edits accumulate THEN the system SHALL surface a "your edit patterns"
  summary: phrases you repeatedly change, keywords you repeatedly add/remove.

Layer B — performance/sales learning (real-when-fed):
- WHEN a user records an outcome for a listing (e.g. units sold, views,
  conversion — manual entry now, marketplace API later) THEN the system SHALL
  persist it linked to the listing.
- WHEN outcome data exists THEN the system SHALL correlate which keywords /
  product types / attributes appear in the user's higher-performing listings vs
  lower-performing ones.
- WHEN a listing underperforms relative to the user's own better listings THEN
  the system SHALL identify the "missing spark" (attributes/keywords present in
  the winners but absent here) and suggest additions.
- WHEN category-level data accumulates (20+ points) THEN the system SHALL
  surface which keywords correlate with better outcomes in that category.
- The system SHALL NOT fabricate sales figures; if no outcome data exists, the
  performance features SHALL clearly state "record outcomes to enable this".

## Out of scope for MVP
- Authentication / multi-user accounts
- Live marketplace data, real scraping, real search ranks
- Payment/billing
- Non-UK countries
- Mobile app
