"""
Pure attribution and empirical-Bayes learning functions (Part B).

No I/O, no LLM, no database access. All functions take plain data and return
plain data so they are fully unit-testable and auditable.

Empirical Bayes shrinkage (B4):
    adjusted = (n * own_effect + k * category_effect) / (n + k)

    k represents how much weight the category mean carries relative to own data.
    With k = 40 and own n = 10: adjusted pulls 80% toward category, 20% own.
    With k = 40 and own n = 200: adjusted is ~83% own, ~17% category.
    k is estimated from the cross-seller variance when ≥ 5 sellers contribute;
    otherwise falls back to the conservative default of 40.

    Formula for k (moment-matching estimator):
        between_var = variance of per-seller means
        within_var  = mean of per-seller variances (pooled)
        k = within_var / max(between_var - within_var/n_mean, 1e-6)
    k is clamped to [5, 500].
"""
from __future__ import annotations

import statistics
from dataclasses import dataclass
from typing import Literal

CONFIDENCE_THRESHOLDS = {"low": 20, "medium": 50}  # total units
DEFAULT_K = 40.0


@dataclass
class AttributionResult:
    own_effect: float | None       # fractional change: (after - before) / before
    before_units: int
    after_units: int
    sample_size: int               # before + after units
    confidence: Literal["not_enough_data", "low", "medium", "high"]
    normalised: bool               # True if trend normalisation was applied


def confidence_label(total_units: int) -> Literal["not_enough_data", "low", "medium", "high"]:
    """Pure: classify confidence from total units in the measurement window."""
    if total_units < 20:
        return "not_enough_data"
    if total_units < CONFIDENCE_THRESHOLDS["medium"]:
        return "low"
    if total_units < 50:
        return "medium"
    return "high"


def per_seller_effect(
    before_units: int,
    after_units: int,
    trend_factor: float = 1.0,
) -> AttributionResult:
    """
    Compute the fractional sales effect of a listing change.

    before_units: total units in the window before the change.
    after_units:  total units in the window after the change.
    trend_factor: overall sales multiplier in the same period across other
                  listings (1.0 = flat, 1.1 = +10% background growth).
                  Applied to normalise seasonality: normalised_after = after / trend_factor.

    Effect = (normalised_after - before) / before.
    Returns None if there is not enough data (< 20 total units).
    """
    total = before_units + after_units
    conf = confidence_label(total)

    if conf == "not_enough_data":
        return AttributionResult(
            own_effect=None,
            before_units=before_units,
            after_units=after_units,
            sample_size=total,
            confidence="not_enough_data",
            normalised=False,
        )

    normalised = abs(trend_factor - 1.0) > 0.01
    adjusted_after = after_units / trend_factor if normalised else float(after_units)

    if before_units == 0:
        effect = 1.0 if adjusted_after > 0 else 0.0
    else:
        effect = (adjusted_after - before_units) / before_units

    return AttributionResult(
        own_effect=round(effect, 4),
        before_units=before_units,
        after_units=after_units,
        sample_size=total,
        confidence=conf,
        normalised=normalised,
    )


def empirical_bayes_k(effects: list[float], default: float = DEFAULT_K) -> float:
    """
    Estimate the Bayes shrinkage factor k from a list of per-seller effects.

    Requires ≥ 5 values to estimate; returns default otherwise.
    Clamps result to [5, 500].
    """
    if len(effects) < 5:
        return default

    try:
        overall_mean = statistics.mean(effects)
        between_var = statistics.variance(effects)          # variance of means
        # Approximate within-seller variance as residual noise.
        within_var = sum((e - overall_mean) ** 2 for e in effects) / len(effects)

        excess = max(between_var - within_var / len(effects), 1e-9)
        k = within_var / excess
    except (statistics.StatisticsError, ZeroDivisionError):
        return default

    return float(max(5.0, min(500.0, k)))


def adjusted_estimate(
    own_effect: float,
    own_n: int,
    category_effect: float,
    k: float = DEFAULT_K,
) -> float:
    """
    Empirical Bayes shrinkage: pull own_effect toward category_effect.
    adjusted = (own_n * own_effect + k * category_effect) / (own_n + k)

    When own_n >> k, adjusted ≈ own_effect (own data dominates).
    When own_n << k, adjusted ≈ category_effect (category prior dominates).
    """
    return (own_n * own_effect + k * category_effect) / (own_n + k)


def aggregate_category_effect(
    per_seller_effects: list[dict],
    min_sellers: int = 5,
) -> dict:
    """
    Aggregate effects across sellers for one (category, marketplace, feature).
    Each dict in per_seller_effects: {workspace_id, effect (float), n (int)}.

    Returns:
      {available: bool, n_sellers, mean_effect, k, message (if not available)}
    """
    n_sellers = len({d["workspace_id"] for d in per_seller_effects})
    if n_sellers < min_sellers:
        return {
            "available": False,
            "n_sellers": n_sellers,
            "min_sellers": min_sellers,
            "message": f"Hidden until {min_sellers} sellers contribute ({n_sellers} so far).",
        }

    effects = [d["effect"] for d in per_seller_effects]
    k = empirical_bayes_k(effects)
    mean_effect = statistics.mean(effects)
    return {
        "available": True,
        "n_sellers": n_sellers,
        "mean_effect": round(mean_effect, 4),
        "k": round(k, 2),
    }
