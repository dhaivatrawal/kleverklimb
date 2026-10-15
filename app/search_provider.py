"""
Pluggable competitor-discovery seam.

MVP reality: the AI models we call don't browse the live web. So competitor
discovery has two honest modes:
  - PASTED: the user supplies competitor listing text (best signal).
  - AI_SUGGESTED: the AI proposes likely competitors + buyer search terms from
    its training knowledge (clearly labelled "not live search results").

This module is the seam for a THIRD mode later: a real search API (SerpAPI,
Bing, Google Programmable Search). When `SEARCH_API_KEY` is set, `enabled()`
returns True and `find_competitors()` would call that API. Until then, callers
fall back to the AI-suggested path — no code change needed later beyond
implementing `_search_api_call`.
"""
from __future__ import annotations

import os


class SearchNotConfigured(RuntimeError):
    """Raised when a real search provider is requested but no key is set."""


def enabled() -> bool:
    """True only when a real search API key is configured."""
    return bool(os.getenv("SEARCH_API_KEY", ""))


def find_competitors(query: str, country: str = "United Kingdom") -> list[dict]:
    """
    Return real top-result competitors for a buyer query. Only works when a
    search API key is configured; otherwise the caller should use the
    AI-suggested path.

    Returns a list of {title, url, snippet} dicts.
    """
    if not enabled():
        raise SearchNotConfigured(
            "No SEARCH_API_KEY set — use the AI-suggested competitor path instead."
        )
    return _search_api_call(query, country)


def _search_api_call(query: str, country: str) -> list[dict]:  # pragma: no cover
    """
    Placeholder for the real integration. Implement against your chosen search
    API here when you have a key. Kept isolated so the rest of the app never
    needs to change.
    """
    raise NotImplementedError(
        "Real search API integration not implemented yet. Set SEARCH_API_KEY "
        "and implement _search_api_call to enable live competitor discovery."
    )
