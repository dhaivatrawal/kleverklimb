# KleverKlimb — Full Feature & Technical Specification

**Purpose of this document:** A complete, honest description of every feature in
the KleverKlimb MVP, with functionality and technical detail, written so it can
be compared against existing tools in the market (Jasper, Copy.ai, Helium 10,
Jungle Scout, Particl, Sellerboard, DataHawk, etc.) to assess differentiation
for a UK Innovator Founder visa.

**Honesty key (used throughout):**
- 🟢 **LIVE** — fully working now on real data.
- 🟡 **DEMO** — full flow built and working, but on sample/simulated data; a
  clean integration seam swaps in real data/APIs later. Labelled as demo in-product.
- 🔵 **ROADMAP** — designed and architected (seam exists), not yet built out.

This honesty is deliberate: every "not-yet-real" capability is built behind a
swap-in seam, so the product upgrades to live data without re-architecture. For
a visa assessment this demonstrates technical foresight rather than overclaiming.

---

## 1. Product Summary

KleverKlimb is a **UK-focused e-commerce copiloting SaaS** that unifies three
things most tools keep separate:

1. **AI listing generation** tuned specifically for UK marketplaces and UK
   compliance, with a per-section refine loop that learns each seller's style.
2. **Competitor intelligence** (discovery, per-product estimates, live public
   data where obtainable, pricing/pack analysis).
3. **Direct publishing** to marketplaces (Amazon first) via official APIs.

The wedge is **UK specialisation + a closed loop** (generate → analyse → refine
→ publish → learn) in one workspace, rather than a single-purpose point tool.

**Stack:** FastAPI (Python) backend · React + Vite + TypeScript frontend ·
SQLAlchemy + SQLite (Postgres-ready) · Claude (Anthropic) as default LLM with a
provider-abstraction layer (Gemini/OpenAI/Perplexity swappable) · Chart.js
visualisations.

---

## 2. Architecture (technical)

```
React (Vite/TS) ──HTTP/JSON──> FastAPI ──> service layer ──> engine ──> SQLite
  pages/components               routers      (app/*.py)      LLM + web        (Postgres-ready)
```

- **Provider abstraction (`ai_clients.py`):** all LLM calls route through
  `ask(provider, prompt)`. `default_provider()` auto-selects whichever key is
  configured; retries with backoff on 429/5xx; honours API `retryDelay`.
  Swapping models is a config change, not a rewrite.
- **Seams for external data/services** (the key architectural pattern):
  - `search_provider.py` — competitor discovery via search API (SerpAPI/Bing) when a key is set.
  - `page_fetcher.py` — best-effort public listing fetch (real).
  - `publisher.py` — marketplace publishing (Amazon SP-API) with live/demo switch.
  - Competitor estimates behind a `data_source` flag (`sample` → `keepa`/etc.).
- **Persistence (`db.py`):** workspace-scoped models so multi-user auth can be
  added without touching downstream tables. Lightweight idempotent migrations.
- **Pure, testable scoring (`scoring.py`):** heuristic scores are deterministic
  functions with no AI/network dependency — transparent and explainable.

---

## 3. Features in Depth

### 3.1 Workspace Onboarding 🟢 LIVE
**What it does:** Captures brand context once; every downstream feature uses it.

**Fields:** company name, platform (Amazon, Etsy, eBay, Shopify, Shein,
Notonthehighstreet, OnBuy, TikTok Shop, own website, other UK), country (UK
enabled; EU countries shown disabled/"coming soon"), product category (built-in
list + custom add), brand name, website, USP, communication style
(benefit-driven / premium / friendly / technical / storytelling), budget tier,
target audience, keywords, known competitors, and your product's price-per-unit.

**Technical:** multi-step React wizard; `Workspace` table; resilient meta-loading
with visible error banner if backend unreachable; workspaces list/switch/delete
(delete cascades to listings, edits, outcomes, analyses).

**Comparison angle:** most copy tools are stateless (you re-enter context each
time). KleverKlimb persists a **brand profile** that conditions all generations
and analyses — closer to a workspace/CRM model than a prompt box.

---

### 3.2 Listing AI (generation) 🟢 LIVE
**What it does:** Generates a full, UK-localised marketplace listing from simple
inputs.

**Inputs:** product images (upload UI), target marketplace (tiles), what's
special, who it's for, price positioning, writing vibe, brand, SKU, buyer search
terms, safety/certifications, product name.

**Output (structured JSON):** title (keyword-rich, length-aware), 5 benefit-led
bullet points, 2–4 paragraph description, keyword block, and a UK-compliance note.

**Technical:** `listing_service.generate_listing()` builds a prompt from
workspace context + inputs (+ learned-style prefix), calls the LLM, and parses
JSON defensively (handles code fences / prose wrapping / partial output). UK
spelling and £ pricing are enforced in the prompt; the model is told **not to
invent certifications** not provided. Persists to `Listing`. Graceful per-field
error handling — a provider failure never crashes the flow.

**Comparison angle vs Jasper/Copy.ai/Helium 10 "Listing Builder":** those
generate copy but are US-centric and generic. KleverKlimb bakes in **UK spelling,
£ pricing, UK compliance awareness, and marketplace-length hints** at generation
time, and produces a **structured** listing (not a blob) ready for direct publish.

---

### 3.3 Per-Section AI Refine + UX 🟢 LIVE
**What it does:** Each section (title, bullets, description, keywords) can be
refined independently with a natural-language instruction ("make it shorter",
"more premium tone", "add long-tail keywords").

**Functionality:**
- "✨ Refine with AI" per section + **quick-refine chips** (one-tap presets).
- **Word & character counts** per field; **marketplace length hints** (e.g.
  Amazon title ~200 chars) that flag when over.
- **Copy per section** and **Copy all**; **Undo** last refine; manual edit mode.
- **Keyword tag editor:** each keyword is a removable chip; add via type/enter or
  comma-paste; whole-set AI refine.

**Technical:** `refine_section()` rewrites one field via the LLM applying the
learned-style prefix, persists it, and logs the instruction + before/after as
feedback. Instruction + diff feed the personalisation engine.

**Comparison angle:** generic tools regenerate the whole output. KleverKlimb does
**surgical, section-level, instruction-driven editing with a feedback trail** —
more like an editor's workflow than a one-shot generator.

---

### 3.4 Personalisation / Self-Learning 🟢 LIVE (text) · 🔵 ROADMAP (sales)
**Layer A — text/edit learning (LIVE):** After 5+ logged edits/refines, the
system asks the LLM to summarise the user's consistent preferences (tone, length,
words/keywords added/removed, recurring instructions) and **prepends that summary
to future generations**. Stored in `ListingSectionEdit` (with the instruction).

**Layer B — performance/sales learning (ROADMAP, real-when-fed):**
`performance_service.py` + `ListingOutcome` model exist. When a user records
outcomes (units/views/conversion — manual now, marketplace API later), the engine
splits listings into higher/lower performers, finds keywords/attributes
over-represented in winners, and flags the **"missing spark"** for
underperformers. Never fabricates sales — states "record outcomes to enable this"
until data exists.

**Comparison angle:** Sellerboard/DataHawk analyse performance but don't feed it
back into generation. KleverKlimb's design **closes the loop** — outcomes inform
future copy per-seller. This per-user learning moat strengthens with usage.

---

### 3.5 Competitor Discovery + Curation 🟢 LIVE (discovery) · 🟡 DEMO (metrics)
**What it does:** Auto-suggests likely competitors for the brand/product, which
the user curates (keep relevant / remove irrelevant).

**Functionality:**
- "✨ Discover competitors" → AI proposes competitors with the **specific
  competing product** (not just brand), marketplace, why-it-competes, price band.
- Curate with keep / ✕ remove; **removed competitors are excluded from future
  discovery** (curation trains the system).
- Manual add by name or URL retained.
- Can **select from your own generated listings** as the "your listing" input
  (links Listing AI ↔ Competitor Analysis).

**Technical:** `competitor_service.discover_competitors()` excludes previously
removed names; `Competitor` model with status (kept/removed), source
(ai_discovered/user_added). Labelled "AI-discovered — not live search."

**Comparison angle:** Helium 10/Jungle Scout require you to know/enter ASINs.
KleverKlimb **proposes** the competitive set from brand context and learns from
curation — lower friction, and product-level rather than brand-level.

---

### 3.6 Per-Competitor Intelligence Profile 🟡 DEMO (+ 🟢 LIVE public fields)
**What it does:** An expandable intel dashboard per competitor product.

**Metrics (sample/estimated, clearly labelled):** price band, rating, review
count, est. monthly units, est. monthly revenue, stock signal, assortment note.

**Sales trend (sample):** a dated 12-week trend (real calendar dates, not "W1"),
with **surge markers** and, on hover + in a list, a **plausible reason tied to
the date** (Black Friday, seasonal peak, bank holiday, etc.).

**Sentiment (sample):** positive/neutral/negative breakdown + "loved" /
"complaints" theme lists.

**Real public data where obtainable (LIVE):** see 3.7.

**Technical:** `competitor_profile()` returns cached, versioned estimates flagged
`sample_data:true`, `data_source:"sample"`. The seam flips to a real provider
(Keepa/Jungle Scout) post-launch with no UI change.

**Comparison angle:** Particl/Jungle Scout sell **estimated** sales/revenue too
(from BSR models) — KleverKlimb's estimates are transparently labelled and
designed to be replaced by licensed data, while adding the UK-listing-quality and
generation loop those tools lack.

---

### 3.7 Live Public Listing Fetch 🟢 LIVE (where sites permit)
**What it does:** When a competitor URL is provided, fetches the **real** public
listing and extracts genuine fields.

**Extracts (real):** product name, price, and — critically — **all pack/variant
options with per-unit prices** and **subscription prices** (Shopify), plus rating
& review count via JSON-LD `aggregateRating`, and discovers a **Trustpilot link**
from the store.

**Per-unit comparison:** computes each pack's per-unit price and shows **"vs you"**
(green if you're cheaper per unit, red if dearer) against your saved unit price.

**Visual distinction:** live-fetched competitors get a green card treatment,
pulsing "live" dot, and per-field live indicators — sample data stays neutral.
"↻ Fetch again" re-pulls current data.

**Technical (`page_fetcher.py`):**
- Shopify fast-path: reads `/products/{handle}.js` for accurate price + per-variant
  data, selects the exact variant from the URL, reads subscription
  `selling_plan_allocations`.
- Generic path: JSON-LD (Product schema, aggregateRating) → og/meta tags → HTML.
- **Robust anti-bot detection:** honestly reports "blocked" for challenge pages
  (Cloudflare "Just a moment", Imperva/Incapsula "Pardon Our Interruption",
  PerimeterX, Distil) instead of scraping garbage — even when served as HTTP 200.
- User-initiated, single-URL, public data only (low-risk; not mass scraping).

**Honest limits:** big retailers with strong bot walls (Amazon, eBay, Boots,
Trustpilot) block free fetches and are reported as blocked. Shopify stores and
sites publishing structured data work well.

**Comparison angle:** This is a genuinely differentiated free-tier capability —
real per-unit and subscription price comparison auto-extracted, with **honest
block handling** most scrapers lack. It degrades to estimates rather than faking.

---

### 3.8 Heuristic SEO / GEO Quality Scores 🟢 LIVE
**What it does:** Transparent internal quality scores (0–100), explicitly **not**
live marketplace ranks.

- **SEO score:** length adequacy + attribute coverage (material, size, care,
  warranty, certification, etc.) + keyword presence + structure.
- **GEO/UK score:** UK-localisation signals (£ pricing, UK spelling, UK terms,
  UK compliance mentions).
- **Projected score** after applying top fixes (bounded ≤ 95).
- **Attribute-coverage chart** (present/missing checklist) + **missing-cert
  detection** (present in competitor text, absent in yours).

**Technical (`scoring.py`):** pure, deterministic, unit-testable functions — no
AI, no network. Fully explainable (important for trust and for a visa panel).

**Comparison angle:** many tools show opaque "scores." KleverKlimb's are
**explainable and honestly framed as quality signals**, not fake ranks.

---

### 3.9 Strategic Competitor Analysis 🟢 LIVE (AI reasoning)
On top of scores, three AI-reasoned strategic lenses:
- **🔍 Discover Market Gaps** — unmet needs / underserved segments / angles rivals miss.
- **⛏️ Mine Competitor Weaknesses** — exploitable weak points (incl. complaints
  when present in competitor text).
- **💷 Evaluate Pricing Strategy** — where you sit vs the market + concrete pricing
  actions, using your budget tier and detected prices.

Plus concrete **gaps**, prioritised **optimisation steps**, and an illustrative
**market keyword table** (labelled AI-generated).

**Comparison angle:** combines quantitative scoring with qualitative strategy in
one view — most tools do one or the other.

---

### 3.10 UK Compliance Engine 🟡 DEMO (source-linked, team-checked)
**What it does:** Surfaces category-based UK compliance flags + VAT-threshold
guidance + missing-cert detection. Rules are **extracted from official UK
government guidance documents** (GOV.UK, OPSS, CMA and similar), and each rule
links back to its source.

**Coverage (sample, 10–15 rows):** Electronics & Tech (UKCA, WEEE, plug safety),
Beauty & Health (Responsible Person, INCI labelling), Toys (UKCA, choking
warnings), Apparel (fibre labelling, nightwear flammability), Food & Drink
(allergens, date marking), Home & Kitchen (furniture fire safety, food-contact).

**Technical (`uk_rules.py`):** lookup table (never AI-invented judgments — all
decisions are deterministic). Each rule carries a review status
(`draft` → `checked` → `legal_reviewed`, or `retired`) and full source provenance
(title, issuing body, URL, page, short quote, dates). Only `checked` and
`legal_reviewed` rules are shown to sellers. AI proposes candidate rules from the
guidance; the KleverKlimb team checks each one against its source before release,
and expert legal review is added later. A rule cannot be marked `checked` without
a source and page. VAT threshold (£90k) check via `vat_rules.py`.

**Disclaimer (exact wording, shown everywhere):** "Based on official UK government
guidance. This is not legal advice. Check the requirements for your own products
with your own solicitor."

**Comparison angle:** **No mainstream listing tool does UK-specific compliance
prompting.** This is a distinctive UK-market feature and a clear defensible niche.

---

### 3.11 Direct Publish to Amazon 🟡 DEMO (full flow, official-API-ready)
**What it does:** Publish a generated listing directly to Amazon.

**Flow (fully built):** Connect Amazon account → set Amazon-required fields
(product type, barcode/GTIN + type, price, quantity, images) → validation (lists
exactly what's missing) → Publish → result (mock ASIN in demo) → **publish
history** table.

**Technical (`publisher.py`):** seam with `live_enabled()` gated on
`AMZ_SPAPI_*` env vars. Demo mode simulates SP-API acceptance; `_publish_amazon_live()`
is the stub where the official **Selling Partner API (Listings Items)** call
drops in, with OAuth (Login with Amazon) replacing the demo connection. Sanctioned,
not scraping. eBay/Etsy/Shopify slot into the same `SUPPORTED` interface.

**Comparison angle:** copy tools stop at generating text you must paste manually.
KleverKlimb **closes the loop to publish** via official APIs — a workflow
integration few generators offer.

---

## 4. Differentiation Summary (for competitor comparison)

| Capability | KleverKlimb | Jasper/Copy.ai | Helium 10 / Jungle Scout | Particl / Sellerboard |
|---|---|---|---|---|
| AI listing generation | ✅ UK-tuned, structured | ✅ generic/US | ⚠️ basic builder | ❌ |
| UK spelling/£/compliance built-in | ✅ | ❌ | ❌ | ❌ |
| Per-section instruction refine + learning | ✅ | ⚠️ regen only | ❌ | ❌ |
| Competitor discovery from brand context | ✅ product-level | ❌ | ⚠️ ASIN entry | ⚠️ |
| Per-unit + subscription price comparison | ✅ auto-extracted | ❌ | ⚠️ | ⚠️ |
| Sales/estimates | 🟡 demo→licensed | ❌ | ✅ (paid models) | ✅ (paid models) |
| UK compliance flags/VAT | ✅ (source-linked, team-checked) | ❌ | ❌ | ❌ |
| Direct publish via official API | 🟡 built, API-ready | ❌ | ⚠️ some | ❌ |
| Closed loop (generate→analyse→publish→learn) | ✅ | ❌ | ❌ | ❌ |

**Core thesis for the visa:** KleverKlimb is not a better single tool; it is a
**UK-specialised closed-loop workflow** unifying generation, competitor
intelligence, compliance, and publishing — with honest data practices and a clear
technical path from demo to licensed/live data.

---

## 5. Honest Limitations & Data Roadmap

- **Competitor sales/revenue/history are sample estimates now** (labelled),
  because that data is proprietary/paid. Roadmap: Amazon via Keepa/Jungle Scout →
  eBay via Marketplace Insights → Etsy partial → own forward-collected history.
- **Live fetch works on permissive sites**; big retailers behind bot-walls are
  reported as blocked (honest). Roadmap: licensed data APIs / proxies at scale.
- **Publishing is demo now**; real Amazon SP-API + OAuth wired post-approval.
- **No auth in MVP** (single implicit user); data model is workspace-scoped so
  auth layers on cleanly.

Every limitation is behind a swap-in seam — the product becomes fully live by
adding keys/credentials and implementing the stubbed calls, with no
re-architecture. This staged, transparent approach is itself a strength for an
innovation assessment.

---

## 6. Prompt to use with Claude for the comparison

> "Using the feature specification below, assess KleverKlimb's uniqueness and
> innovation versus current market tools (Jasper, Copy.ai, Helium 10, Jungle
> Scout, Particl, Sellerboard, DataHawk, Sellbrite, and any UK-specific tools).
> For each feature, state whether it is novel, incremental, or commoditised, and
> score overall differentiation for a UK Innovator Founder visa (innovation,
> viability, scalability). Be critical and flag anything an assessor would
> challenge. [Paste sections 1–5.]"
