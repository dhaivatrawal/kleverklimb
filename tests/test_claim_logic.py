"""
Pure-function tests for claim_logic.py — Part A.
All deterministic, no I/O, no LLM calls.
"""
from datetime import date, timedelta

import pytest
from app.claim_logic import (
    RISK_CLAIM_TYPES,
    blocks_publish,
    claim_status_from_candidates,
    expiry_status,
    is_risk_type,
    is_valid_evidence,
    resolve_status,
    select_candidates,
)

TODAY = date.today()
YESTERDAY = TODAY - timedelta(days=1)
TOMORROW = TODAY + timedelta(days=1)
FAR = TODAY + timedelta(days=365)
SOON = TODAY + timedelta(days=30)  # within 60-day warning window


# --- is_risk_type ---

def test_risk_types_known():
    for t in ("certification", "safety", "health_or_cosmetic_effect", "environmental"):
        assert is_risk_type(t)


def test_non_risk_types():
    for t in ("material", "performance", "comparative", "age_suitability"):
        assert not is_risk_type(t)


# --- expiry_status ---

def test_expiry_ok():
    assert expiry_status(FAR) == "ok"


def test_expiry_warn():
    assert expiry_status(SOON) == "warn"


def test_expiry_expired():
    assert expiry_status(YESTERDAY) == "expired"


def test_expiry_none():
    assert expiry_status(None) == "ok"


def test_expiry_today_boundary():
    # expires_on == today means the document is still within today (expires at
    # end of day), so it falls into the 0-day warning band, not "expired".
    assert expiry_status(TODAY) == "warn"


# --- is_valid_evidence ---

def test_valid_evidence_confirmed_not_expired():
    assert is_valid_evidence(True, FAR)


def test_valid_evidence_unconfirmed():
    assert not is_valid_evidence(False, FAR)


def test_valid_evidence_expired():
    assert not is_valid_evidence(True, YESTERDAY)


def test_valid_evidence_no_expiry():
    assert is_valid_evidence(True, None)


def test_valid_evidence_warn_still_valid():
    # Expiring within 60 days is a WARNING, not expired — still valid.
    assert is_valid_evidence(True, SOON)


# --- select_candidates ---

def _doc(confirmed, expires_on, types):
    return {"id": 1, "confirmed": confirmed, "expires_on": expires_on, "claim_types_supported": types, "scope": "", "standard": "", "doc_type": ""}


def test_select_candidates_match():
    docs = [_doc(True, FAR, ["certification", "safety"])]
    assert len(select_candidates("certification", docs)) == 1


def test_select_candidates_type_mismatch():
    docs = [_doc(True, FAR, ["material"])]
    assert select_candidates("certification", docs) == []


def test_select_candidates_unconfirmed_excluded():
    docs = [_doc(False, FAR, ["certification"])]
    assert select_candidates("certification", docs) == []


def test_select_candidates_expired_excluded():
    docs = [_doc(True, YESTERDAY, ["certification"])]
    assert select_candidates("certification", docs) == []


def test_select_candidates_multiple():
    docs = [
        _doc(True, FAR, ["certification"]),
        _doc(True, FAR, ["certification", "safety"]),
        _doc(False, FAR, ["certification"]),   # excluded
        _doc(True, YESTERDAY, ["certification"]),  # excluded
    ]
    assert len(select_candidates("certification", docs)) == 2


# --- resolve_status ---

def test_resolve_yes_wins():
    assert resolve_status(["no", "partial", "yes"]) == "supported"


def test_resolve_partial():
    assert resolve_status(["no", "partial"]) == "needs_confirmation"


def test_resolve_all_no():
    assert resolve_status(["no", "no"]) == "unsupported"


def test_resolve_empty():
    assert resolve_status([]) == "unsupported"


# --- claim_status_from_candidates ---

def test_status_no_candidates():
    assert claim_status_from_candidates([], ["yes"]) == "unsupported"


def test_status_with_candidates_yes():
    assert claim_status_from_candidates([{}], ["yes"]) == "supported"


def test_status_with_candidates_partial():
    assert claim_status_from_candidates([{}], ["no", "partial"]) == "needs_confirmation"


# --- blocks_publish ---

def test_blocks_publish_risk_unsupported():
    assert blocks_publish("certification", "unsupported") is True
    assert blocks_publish("safety", "needs_confirmation") is True


def test_blocks_publish_risk_supported():
    assert blocks_publish("certification", "supported") is False


def test_blocks_publish_non_risk_unsupported():
    # Non-risk unsupported does NOT block.
    assert blocks_publish("material", "unsupported") is False
    assert blocks_publish("performance", "needs_confirmation") is False


def test_blocks_publish_all_risk_types():
    for rt in RISK_CLAIM_TYPES:
        assert blocks_publish(rt, "unsupported") is True
        assert blocks_publish(rt, "supported") is False
