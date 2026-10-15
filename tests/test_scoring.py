"""Unit tests for the pure heuristic scoring functions (Phase 1 §8)."""
from app import scoring


WEAK = "Wool socks. Nice."
STRONG = (
    "80% merino wool hiking socks, size UK 7-11, machine washable, "
    "blister-resistant seam, 2-year warranty. Perfect for winter walks. "
    "Colour: grey. Price £14.99, Royal Mail next-day."
)


def test_scores_are_zero_for_empty():
    assert scoring.listing_quality_score("") == 0
    assert scoring.ai_readiness_score("") == 0


def test_strong_beats_weak_listing_quality():
    assert scoring.listing_quality_score(STRONG) > scoring.listing_quality_score(WEAK)


def test_ai_readiness_rewards_uk_signals():
    # STRONG has £, UK sizing, Royal Mail → higher UK/AI-readiness than WEAK.
    assert scoring.ai_readiness_score(STRONG) > scoring.ai_readiness_score(WEAK)


def test_scores_bounded_0_100():
    for text in (WEAK, STRONG, ""):
        assert 0 <= scoring.listing_quality_score(text) <= 100
        assert 0 <= scoring.ai_readiness_score(text) <= 100


def test_renamed_aliases_match_legacy():
    # New names must equal the legacy functions they replaced.
    assert scoring.listing_quality_score(STRONG) == scoring.seo_score(STRONG)
    assert scoring.ai_readiness_score(STRONG) == scoring.geo_score(STRONG)


def test_projected_never_exceeds_100():
    assert scoring.projected_score(40, 10) <= 100
    assert scoring.projected_score(99, 10) == 100


def test_missing_attributes_detects_gap():
    missing = scoring.missing_attributes(WEAK, STRONG)
    assert "warranty/guarantee" in missing
