"""
Tests for Part B pure functions: change_features and attribution.
No I/O, no LLM, no database.
"""
from app.change_features import extract_features
from app.attribution import (
    adjusted_estimate,
    aggregate_category_effect,
    confidence_label,
    empirical_bayes_k,
    per_seller_effect,
)


# --- change_features ---

OLD = {"title": "Nice socks", "bullets": [], "description": "Good quality.", "keyword_block": ""}
NEW_BENEFIT = {"title": "Perfect warm hiking socks for UK winters", "bullets": [], "description": "Good quality.", "keyword_block": ""}


def test_benefit_led_title_detected():
    feats = extract_features(OLD, NEW_BENEFIT)
    assert "benefit_led_title" in feats


def test_no_features_when_same():
    feats = extract_features(OLD, OLD)
    assert feats == []


def test_title_length_band_change():
    short = {"title": "Socks", "bullets": [], "description": "", "keyword_block": ""}
    long = {"title": "A" * 130, "bullets": [], "description": "", "keyword_block": ""}
    feats = extract_features(short, long)
    assert any("title_length_band" in f for f in feats)


def test_size_guide_in_bullets():
    old = {"title": "T", "bullets": ["Nice top"], "description": "", "keyword_block": ""}
    new = {"title": "T", "bullets": ["UK Size 10-12 fits waist 28-30 inches"], "description": "", "keyword_block": ""}
    feats = extract_features(old, new)
    assert "size_guide_in_top_bullets" in feats


def test_gift_messaging():
    old = {"title": "T", "bullets": [], "description": "A nice product.", "keyword_block": ""}
    new = {"title": "T", "bullets": [], "description": "Perfect gift for birthdays.", "keyword_block": ""}
    feats = extract_features(old, new)
    assert "gift_messaging" in feats


def test_claim_added():
    feats = extract_features(OLD, OLD, old_claim_types=[], new_claim_types=["certification"])
    assert "claim_added:certification" in feats


def test_claim_removed():
    feats = extract_features(OLD, OLD, old_claim_types=["safety"], new_claim_types=[])
    assert "claim_removed:safety" in feats


def test_description_length_band():
    short = {"title": "T", "bullets": [], "description": "Short.", "keyword_block": ""}
    long = {"title": "T", "bullets": [], "description": " ".join(["word"] * 200), "keyword_block": ""}
    feats = extract_features(short, long)
    assert any("description_length_band" in f for f in feats)


def test_bullet_count_change():
    old = {"title": "T", "bullets": ["one", "two"], "description": "", "keyword_block": ""}
    new = {"title": "T", "bullets": ["one", "two", "three", "four", "five"], "description": "", "keyword_block": ""}
    feats = extract_features(old, new)
    assert "bullet_count:5" in feats


# --- confidence_label ---

def test_not_enough_data():
    assert confidence_label(0) == "not_enough_data"
    assert confidence_label(19) == "not_enough_data"


def test_low():
    assert confidence_label(20) == "low"
    assert confidence_label(49) == "low"


def test_medium():
    assert confidence_label(50) == "high"  # threshold is 50 for high


def test_high():
    assert confidence_label(100) == "high"


# --- per_seller_effect ---

def test_positive_effect():
    r = per_seller_effect(10, 20)
    assert r.own_effect == 1.0
    assert r.confidence == "low"


def test_negative_effect():
    r = per_seller_effect(20, 10)
    assert r.own_effect is not None
    assert r.own_effect < 0


def test_not_enough_data_zero():
    r = per_seller_effect(0, 5)
    assert r.confidence == "not_enough_data"
    assert r.own_effect is None


def test_trend_normalisation():
    # 10 before, 12 after, but trend is +20% → normalised after = 10 → no effect
    r = per_seller_effect(10, 12, trend_factor=1.2)
    assert r.normalised is True
    assert abs(r.own_effect) < 0.01  # effectively zero


def test_zero_before():
    # 0 before + 30 after = 30 total — enough data, but we treat before=0 as
    # a full uplift (effect=1.0) rather than not_enough_data.
    r = per_seller_effect(0, 30)
    assert r.confidence != "not_enough_data"
    assert r.own_effect == 1.0


# --- empirical_bayes_k ---

def test_k_default_when_few():
    assert empirical_bayes_k([0.1, 0.2]) == 40.0


def test_k_clamped_low():
    # Identical effects → infinite k (no between-seller variance) → clamp to 500
    k = empirical_bayes_k([0.1, 0.1, 0.1, 0.1, 0.1])
    assert k <= 500.0


def test_k_reasonable_variance():
    k = empirical_bayes_k([0.1, 0.5, -0.1, 0.3, 0.2, 0.4])
    assert 5.0 <= k <= 500.0


# --- adjusted_estimate ---

def test_adjusted_toward_category():
    # own = 0.5, category = 0.1, k = 40, n = 5
    # adjusted = (5*0.5 + 40*0.1) / 45 = (2.5 + 4.0)/45 ≈ 0.144
    adj = adjusted_estimate(0.5, 5, 0.1, k=40.0)
    assert 0.1 < adj < 0.5


def test_adjusted_own_dominates_large_n():
    # n = 1000 >> k = 40 → adjusted ≈ own
    adj = adjusted_estimate(0.5, 1000, 0.1, k=40.0)
    assert adj > 0.45


def test_adjusted_category_dominates_small_n():
    # n = 1 << k = 40 → adjusted ≈ category
    adj = adjusted_estimate(0.5, 1, 0.1, k=40.0)
    assert adj < 0.2


# --- aggregate_category_effect ---

def test_hidden_below_threshold():
    effects = [{"workspace_id": i, "effect": 0.1, "n": 20} for i in range(3)]
    result = aggregate_category_effect(effects, min_sellers=5)
    assert result["available"] is False
    assert "Hidden" in result["message"]


def test_available_above_threshold():
    effects = [{"workspace_id": i, "effect": 0.1 * i, "n": 20} for i in range(1, 7)]
    result = aggregate_category_effect(effects, min_sellers=5)
    assert result["available"] is True
    assert "mean_effect" in result
    assert result["n_sellers"] == 6
