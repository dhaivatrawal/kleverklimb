"""Tests for DEMO_MODE gating of sample competitor data (Phase 1 §5)."""
from app import competitor_service
from app.config import settings


SAMPLE_PROFILE = {
    "est_price_band": "£10–£20",
    "est_rating": 4.5,
    "est_review_count": 500,
    "est_monthly_units": 800,
    "est_monthly_revenue_gbp": 12000,
    "trend_points": [{"units": 1}],
    "surges": [{"reason": "x"}],
    "sentiment": {"positive": 0.7},
    "live": {},
}

PROFILE_WITH_LIVE = {
    "est_price_band": "£46.99",
    "est_monthly_units": 800,     # sample
    "est_monthly_revenue_gbp": 12000,  # sample
    "live": {"fetched": True, "price": "£46.99", "per_unit": "£1.96"},
}


def test_demo_off_hides_sample_fields(monkeypatch):
    monkeypatch.setattr(settings, "DEMO_MODE", False)
    out = competitor_service._gate_sample_fields(SAMPLE_PROFILE)
    assert out["demo_mode"] is False
    for f in ("est_monthly_units", "est_monthly_revenue_gbp", "trend_points",
              "surges", "sentiment", "est_rating", "est_review_count"):
        assert f not in out
    assert out["sample_unavailable"]  # honest reason, no numbers


def test_demo_on_keeps_sample_fields(monkeypatch):
    monkeypatch.setattr(settings, "DEMO_MODE", True)
    out = competitor_service._gate_sample_fields(SAMPLE_PROFILE)
    assert out["demo_mode"] is True
    assert out["est_monthly_units"] == 800
    assert out["sentiment"] == {"positive": 0.7}


def test_demo_off_keeps_live_fields(monkeypatch):
    monkeypatch.setattr(settings, "DEMO_MODE", False)
    out = competitor_service._gate_sample_fields(PROFILE_WITH_LIVE)
    # real fetched price band survives; sample sales/revenue are stripped
    assert out["est_price_band"] == "£46.99"
    assert out["live"]["per_unit"] == "£1.96"
    assert "est_monthly_units" not in out
    assert "est_monthly_revenue_gbp" not in out
