"""
Pure, deterministic claim-verification logic.

No I/O, no LLM calls, no database access — only data-in / result-out.
These are the functions that decide claim status and publish blocking,
so they must be unit-tested and never delegate to a model.
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Literal

# Types that carry enough risk to block publishing if unsupported.
RISK_CLAIM_TYPES: frozenset[str] = frozenset({
    "certification",
    "safety",
    "health_or_cosmetic_effect",
    "environmental",
})


def is_risk_type(claim_type: str) -> bool:
    """True if this claim type blocks publish when unsupported."""
    return claim_type in RISK_CLAIM_TYPES


def expiry_status(
    expires_on: date | None,
    today: date | None = None,
    warn_days: int = 60,
) -> Literal["ok", "warn", "expired"]:
    """
    ok      — no expiry or more than warn_days away.
    warn    — expires within warn_days.
    expired — already expired.
    """
    if expires_on is None:
        return "ok"
    ref = today or date.today()
    if expires_on < ref:
        return "expired"
    if expires_on <= ref + timedelta(days=warn_days):
        return "warn"
    return "ok"


def is_valid_evidence(
    confirmed: bool,
    expires_on: date | None,
    today: date | None = None,
) -> bool:
    """
    Evidence is valid only when confirmed by the seller AND not expired.
    'warn' (expiring soon) is still valid until it actually expires.
    """
    if not confirmed:
        return False
    return expiry_status(expires_on, today) != "expired"


def select_candidates(
    claim_type: str,
    evidence_docs: list[dict],
    today: date | None = None,
) -> list[dict]:
    """
    Return confirmed, unexpired evidence documents whose
    claim_types_supported includes claim_type. Pure, deterministic.

    Each dict must have: confirmed (bool), expires_on (date|None),
    claim_types_supported (list[str]).
    """
    result = []
    for doc in evidence_docs:
        if not is_valid_evidence(doc.get("confirmed", False), doc.get("expires_on"), today):
            continue
        if claim_type in (doc.get("claim_types_supported") or []):
            result.append(doc)
    return result


def resolve_status(
    llm_results: list[str],
) -> Literal["supported", "needs_confirmation", "unsupported"]:
    """
    Decide claim status from a list of LLM 'supports' values
    ('yes', 'partial', 'no'). Never calls the LLM — receives its output.

    Rules (in priority order):
      any 'yes'     → supported
      any 'partial' → needs_confirmation
      else          → unsupported (includes empty list)
    """
    if "yes" in llm_results:
        return "supported"
    if "partial" in llm_results:
        return "needs_confirmation"
    return "unsupported"


def claim_status_from_candidates(
    candidates: list[dict],
    match_results: list[str],
) -> Literal["supported", "needs_confirmation", "unsupported"]:
    """
    Combined: if there are no candidates at all → unsupported immediately,
    otherwise resolve from match_results. Keeps the two steps independent.
    """
    if not candidates:
        return "unsupported"
    return resolve_status(match_results)


def blocks_publish(claim_type: str, status: str) -> bool:
    """
    True when the claim is a risk type AND its status is not 'supported'.
    This is the sole gating function — pure, no LLM.
    """
    return is_risk_type(claim_type) and status != "supported"
