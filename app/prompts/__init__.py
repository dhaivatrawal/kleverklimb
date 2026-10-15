"""
Versioned LLM prompt registry.

Every prompt the app sends to an LLM lives here with an explicit version string.
The version is recorded alongside each stored output (e.g. a generated listing,
a refine edit) so we can trace which prompt produced which result and evaluate
prompt changes over time (Phase 2 evaluation harness depends on this).

Convention:
- Each prompt is a builder function returning the final prompt string.
- Each has a module-level VERSION constant, exposed via PROMPT_VERSIONS.
- Bump the VERSION whenever a prompt's wording changes.
"""
from app.prompts import listing as _listing
from app.prompts import refine as _refine
from app.prompts import competitor as _competitor
from app.prompts import analysis as _analysis
from app.prompts import style as _style
from app.prompts import geo as _geo
from app.prompts import evidence as _evidence

PROMPT_VERSIONS = {
    "listing": _listing.VERSION,
    "listing_v2": _listing.VERSION_V2,
    "refine": _refine.VERSION,
    "competitor_discover": _competitor.DISCOVER_VERSION,
    "competitor_profile": _competitor.PROFILE_VERSION,
    "analysis_gaps": _analysis.GAPS_VERSION,
    "analysis_strategy": _analysis.STRATEGY_VERSION,
    "market_table": _analysis.MARKET_VERSION,
    "style_summary": _style.VERSION,
    "geo_queries": _geo.QUERIES_VERSION,
    "geo_recommend": _geo.RECOMMEND_VERSION,
    "evidence_extract": _evidence.EVIDENCE_EXTRACT_VERSION,
    "claim_extract": _evidence.CLAIM_EXTRACT_VERSION,
    "claim_match": _evidence.CLAIM_MATCH_VERSION,
    "claim_rewrite": _evidence.CLAIM_REWRITE_VERSION,
}

# Re-export builders for convenient import.
build_listing_prompt = _listing.build
LISTING_VERSION = _listing.VERSION

build_refine_prompt = _refine.build
REFINE_VERSION = _refine.VERSION

build_style_prompt = _style.build
STYLE_VERSION = _style.VERSION
