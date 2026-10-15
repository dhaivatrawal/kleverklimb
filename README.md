# KleverKlimb — UK E-commerce Listing & Competitor SaaS (MVP)

A UK-focused SaaS that helps e-commerce sellers write better marketplace
listings and understand how they compare to competitors. The MVP is a working
web app: a **FastAPI** backend (Python) and a **React + Vite + TypeScript**
frontend, built on the AI engine in `app/`.

## Running the full MVP (two terminals)

Simplest — use the helper scripts from the repo root:

```bash
./run_backend.sh     # terminal 1 — FastAPI on :8000 (auto-reload)
./run_frontend.sh    # terminal 2 — React/Vite on :5173 (installs deps on first run)
```

Or run them manually:

**1. Backend** (from repo root):
```bash
venv/bin/uvicorn api.main:app --reload --port 8000
```
API docs at http://localhost:8000/docs. The `--reload` flag auto-restarts the
server when you edit backend code.

**2. Frontend** (from `frontend/`):
```bash
npm install        # first time only
npm run dev
```
Open http://localhost:5173

**Troubleshooting:** if dropdowns are empty or a page shows a "couldn't reach
the backend" banner, the backend isn't running — start it with `./run_backend.sh`.

The app needs a working AI key in `.env` (currently `ANTHROPIC_API_KEY`,
default provider Claude). Flow: create a workspace → Listing AI or Competitor
Analysis.

## MVP features
- **Workspace onboarding** — company, platform, UK, category (+ custom), brand,
  USP, style, budget, audience, keywords, competitors.
- **Listing AI** — generates a full UK-localised listing; per-section editing
  feeds a personalisation loop that learns your style after a few edits.
- **Competitor Analysis** — heuristic SEO + GEO/UK quality scores, gaps,
  prioritised optimisation steps, an illustrative market keyword table, a UK
  compliance table, missing-cert detection, and charts.

## Honesty boundaries (deliberate, documented in the spec)
- Competitors are **user-pasted or AI-suggested** (labelled "not live search").
  A `search_provider` seam is ready for a real search API key later.
- Scores are **internal heuristic quality scores (0–100)**, not live ranks.
- The market keyword table is **illustrative/AI-generated**, not live data.
- UK compliance is a **10–15 row sample table pending solicitor review**.
- Sales-driven learning is **real-when-fed** — the app never invents sales; it
  activates once you record listing outcomes.

Full spec: `.kiro/specs/kleverklimb-mvp/`.

---

## Underlying engine (`app/`)

The original backend engine, reused by the API. Covers:

1. **Visibility Engine** — queries AI models (OpenAI, Perplexity, Gemini) to check if a product gets mentioned for buyer-style queries
2. **Gap Diagnostic** — compares seller's listing vs. a competitor's, explains the difference
3. **Edit Tracker** — logs what a user changes after generation, builds a per-user style profile over time
4. **UK Rules Engine** — lookup table for category-based UK compliance flags (informational only, not advice)
5. **Trend Aggregator** — turns stored historical checks into visibility-over-time data, and (once enough volume exists) cross-user pattern insights

## Project layout

```
kleverklimb-engine/
├── app/
│   ├── __init__.py
│   ├── config.py          # API keys, settings (env-based)
│   ├── db.py               # SQLAlchemy models + session setup
│   ├── ai_clients.py        # Wrappers for OpenAI/Perplexity/Gemini calls
│   ├── visibility_engine.py # Feature 1: visibility check
│   ├── gap_diagnostic.py    # Feature 2: listing comparison
│   ├── edit_tracker.py      # Feature 5: learns from user edits
│   ├── uk_rules.py          # Feature 6: UK compliance flagging
│   └── trend_aggregator.py  # Feature 3 + 4: history + dataset insights
├── requirements.txt
├── .env.example
└── run_demo.py              # A CLI script to test the whole pipeline end-to-end
```

## Setup

```bash
python -m venv venv
source venv/bin/activate       # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env           # then fill in your real API keys
python run_demo.py             # runs a sample end-to-end check
```

### API keys — you only need one

The engine runs with **any single provider key** set in `.env`. It only calls
the providers that actually have a key configured, so you don't need all three.
For example, with just a Gemini key set, the Visibility Check and Gap Diagnostic
run entirely on Gemini.

Relevant `.env` settings:

```ini
GEMINI_API_KEY=your-key-here
# Optional overrides:
GEMINI_MODEL=gemini-3.6-flash   # model to call; check available models with:
                                #   GET https://generativelanguage.googleapis.com/v1beta/models?key=YOUR_KEY
DEFAULT_PROVIDER=gemini         # used when a caller doesn't specify a provider
```

If none of `OPENAI_API_KEY`, `PERPLEXITY_API_KEY`, or `GEMINI_API_KEY` is set,
AI-backed features raise a clear "no provider configured" error instead of
failing silently.

## Design principles baked in

- **No scraping.** Competitor listing text is always user-supplied (pasted), never auto-scraped — avoids ToS/legal risk discussed earlier.
- **UK rules are lookup, not generative.** The AI never invents compliance advice; it only surfaces pre-written, human-reviewed entries from `uk_rules.py`. This must be reviewed by a solicitor before going live with real users — the table here is a placeholder structure, not real legal content.
- **Database-first.** Every check, diagnostic, and edit is stored — this history *is* the product's long-term moat, so the schema is deliberately designed for time-series and aggregate queries from day one, not bolted on later.
