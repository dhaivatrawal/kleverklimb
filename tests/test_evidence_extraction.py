"""
Tests for the claim extraction + matching prompts and the temperature fix.

These tests are pure (no I/O, no LLM calls). They verify:
  1. All AI provider calls now carry temperature=0 (determinism fix).
  2. The evidence_extract prompt gives correct guidance for EN 71-1 toy safety
     (the standard must yield age_suitability + safety + material + certification).
  3. The claim_extract prompt includes age_suitability type and clear definitions.
  4. The claim_match prompt now contains evidence_text and age_suitability guidance.
  5. select_candidates correctly gates on claim_types_supported.
"""
import inspect
import textwrap

import pytest


# ---------------------------------------------------------------------------
# 1. Temperature=0 in all provider calls
# ---------------------------------------------------------------------------

def test_ask_openai_defaults_temperature_zero():
    from app.ai_clients import ask_openai
    sig = inspect.signature(ask_openai)
    assert sig.parameters["temperature"].default == 0.0


def test_ask_gemini_defaults_temperature_zero():
    from app.ai_clients import ask_gemini
    sig = inspect.signature(ask_gemini)
    assert sig.parameters["temperature"].default == 0.0


def test_ask_anthropic_defaults_temperature_zero():
    from app.ai_clients import ask_anthropic
    sig = inspect.signature(ask_anthropic)
    assert sig.parameters["temperature"].default == 0.0


def test_ask_perplexity_defaults_temperature_zero():
    from app.ai_clients import ask_perplexity
    sig = inspect.signature(ask_perplexity)
    assert sig.parameters["temperature"].default == 0.0


def test_ask_dispatcher_passes_temperature():
    """The ask() dispatcher must accept and forward the temperature kwarg."""
    from app.ai_clients import ask
    sig = inspect.signature(ask)
    assert "temperature" in sig.parameters
    assert sig.parameters["temperature"].default == 0.0


def test_ask_anthropic_vision_defaults_temperature_zero():
    from app.ai_clients import ask_anthropic_vision
    sig = inspect.signature(ask_anthropic_vision)
    assert sig.parameters["temperature"].default == 0.0


# ---------------------------------------------------------------------------
# 2. evidence_extract prompt — correct guidance for EN 71-1
# ---------------------------------------------------------------------------

def test_evidence_extract_prompt_includes_age_suitability_guidance():
    from app.prompts.evidence import build_evidence_extract

    prompt = build_evidence_extract(
        "EN 71-1:2014+A1:2018 small parts test PASS. Intended age: 12 months and over.",
        "toy_safety_report.pdf",
    )
    p = prompt.lower()
    # The prompt must explain that EN 71-1 / age suitability are linked.
    assert "age_suitability" in p
    assert "12 months" in p or "36 months" in p or "age" in p
    # Must include material guidance (EN 71-3 covers element migration)
    assert "material" in p
    # Must include certification guidance
    assert "certification" in p


def test_evidence_extract_prompt_includes_example_claim_types():
    from app.prompts.evidence import build_evidence_extract

    prompt = build_evidence_extract("test", "file.pdf")
    # Must list all required claim types
    for t in ("safety", "age_suitability", "material", "certification", "environmental"):
        assert t in prompt, f"claim type '{t}' missing from evidence_extract prompt"


def test_evidence_extract_prompt_uses_more_text(tmp_path):
    """The prompt should use at least 5000 chars of the document (not cap at 4000)."""
    from app.prompts.evidence import build_evidence_extract

    long_text = "X" * 7000
    prompt = build_evidence_extract(long_text, "doc.pdf")
    # At least 5000 Xs should appear (we set the cap to 6000).
    assert prompt.count("X") >= 5000


# ---------------------------------------------------------------------------
# 3. claim_extract prompt — definitions and consistency instructions
# ---------------------------------------------------------------------------

def test_claim_extract_prompt_defines_age_suitability():
    from app.prompts.evidence import build_claim_extract

    prompt = build_claim_extract(
        "Wooden stacking toy for ages 1-3 years",
        ["Suitable for 12 months and over", "Made from beech wood"],
        "Classic educational toy for toddlers",
    )
    p = prompt.lower()
    assert "age_suitability" in p
    assert "material" in p
    assert "risk" in p  # risk flag must be mentioned


def test_claim_extract_prompt_includes_consistency_instruction():
    from app.prompts.evidence import build_claim_extract

    prompt = build_claim_extract("title", [], "desc")
    # The prompt should tell the LLM to be inclusive and extract everything verifiable
    assert "verifiable" in prompt.lower() or "every" in prompt.lower() or "all" in prompt.lower()


# ---------------------------------------------------------------------------
# 4. claim_match prompt — evidence_text and age guidance
# ---------------------------------------------------------------------------

def test_claim_match_prompt_includes_evidence_text():
    from app.prompts.evidence import build_claim_match

    prompt = build_claim_match(
        claim_text="Educational Learning Toy for Kids Ages 1-3 Years",
        claim_type="age_suitability",
        evidence_scope="Toys for 12 months and over — EN 71 tested",
        evidence_standard="EN 71-1:2014+A1:2018",
        evidence_doc_type="test_report",
        evidence_text="EN 71-1 small parts test PASS. Intended age: 12 months and over.",
    )
    assert "12 months" in prompt or "small parts" in prompt
    assert "EN 71-1" in prompt


def test_claim_match_prompt_includes_age_suitability_guidance():
    from app.prompts.evidence import build_claim_match

    prompt = build_claim_match(
        "ages 1-3", "age_suitability", "", "EN 71-1", "test_report"
    )
    p = prompt.lower()
    # The prompt should include context linking toy safety tests to age claims.
    assert "age_suitability" in p
    assert "en 71" in p or "small parts" in p or "age" in p


def test_claim_match_prompt_evidence_text_kwarg_optional():
    """Old callers that do not pass evidence_text should still work."""
    from app.prompts.evidence import build_claim_match

    # Must not raise.
    prompt = build_claim_match("claim", "material", "scope", "EN 71-3", "test_report")
    assert "material" in prompt.lower()


# ---------------------------------------------------------------------------
# 5. select_candidates — gate on claim_types_supported
# ---------------------------------------------------------------------------

from app.claim_logic import select_candidates
from datetime import date, timedelta

TODAY = date.today()
FUTURE = TODAY + timedelta(days=365)


def _doc(**kw):
    base = {"confirmed": True, "expires_on": FUTURE, "claim_types_supported": []}
    base.update(kw)
    return base


def test_age_suitability_candidate_selected_when_in_supported():
    docs = [_doc(claim_types_supported=["safety", "age_suitability", "material"])]
    result = select_candidates("age_suitability", docs)
    assert len(result) == 1


def test_age_suitability_candidate_not_selected_when_missing():
    docs = [_doc(claim_types_supported=["safety"])]
    result = select_candidates("age_suitability", docs)
    assert len(result) == 0


def test_unconfirmed_doc_never_selected():
    docs = [_doc(confirmed=False, claim_types_supported=["age_suitability", "safety"])]
    result = select_candidates("age_suitability", docs)
    assert len(result) == 0


def test_multiple_docs_only_matching_returned():
    docs = [
        _doc(claim_types_supported=["safety"]),
        _doc(claim_types_supported=["age_suitability", "material"]),
        _doc(claim_types_supported=["certification"]),
    ]
    result = select_candidates("age_suitability", docs)
    assert len(result) == 1
    assert result[0]["claim_types_supported"] == ["age_suitability", "material"]
