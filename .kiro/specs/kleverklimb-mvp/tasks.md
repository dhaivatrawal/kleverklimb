# KleverKlimb MVP — Implementation Tasks

## Backend

- [ ] 1. Add dependencies: fastapi, uvicorn, pydantic (requirements.txt)
- [ ] 2. Extend `app/db.py` with Workspace, Category, Listing, ListingSectionEdit,
      ListingOutcome, CompetitorAnalysis models (workspace-scoped)
- [ ] 3. `app/scoring.py` — pure heuristic SEO + GEO/UK scoring functions + tests
- [ ] 4. `app/listing_service.py` — prompt build + AI call + JSON parse +
      persistence + personalization prefix
- [ ] 5. `app/search_provider.py` — pluggable competitor discovery (seam; AI
      fallback when no SEARCH_API_KEY)
- [ ] 6. `app/analysis_service.py` — competitor sourcing + scores + gaps + steps +
      market table + compliance + charts data
- [ ] 7. `app/performance_service.py` — outcomes + winners/losers + missing spark
- [ ] 8. `api/main.py` — FastAPI app, CORS, routers
- [ ] 9. Routers: meta, workspaces, listings, outcomes/performance, analysis
- [ ] 10. Backend smoke test: /api/health + generate (mocked AI) + scoring units

## Frontend

- [ ] 9. Scaffold Vite React+TS app in `frontend/`, add chart.js + react-chartjs-2
- [ ] 10. `api/client.ts` typed API wrapper + `types.ts`
- [ ] 11. Onboarding wizard (workspace setup, all fields, custom category, UK-only)
- [ ] 12. Dashboard (choose Listing AI / Competitor Analysis, list past listings)
- [ ] 13. Listing AI page (form → generate → sections with per-section edit/save)
- [ ] 14. Competitor Analysis page (inputs → charts, scores, compliance, steps)
- [ ] 15. Styling pass (clean, UK/professional; disclaimers on scores + compliance)

## Integration

- [ ] 16. Run backend + frontend, verify full flow: onboard → generate → edit → analyse
- [ ] 17. Update README with run instructions for the full stack
