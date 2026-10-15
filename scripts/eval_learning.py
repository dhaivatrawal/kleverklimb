#!/usr/bin/env python3
"""
Evaluate the outcome-learning pipeline against the seeded sample sellers (B8).

Compares own-data-only attribution vs pooled adjusted estimates and measures:
  - MAE (mean absolute error of effect estimate)
  - Correct sign rate (did we predict the direction correctly?)
  - False discovery rate by sales-volume band

The seeded data contains known planted effects:
  benefit_led_title → +15% on etsy
  size_guide_in_top_bullets → +8% on ebay
  gift_messaging → +6% etsy, +10% notonthehighstreet

Run:  venv/bin/python scripts/eval_learning.py

Results saved to data/eval_results/learning_<timestamp>.json
"""
from __future__ import annotations

import json, os, sys
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from app.db import init_db, get_session, ListingOutcome, ListingVersion, Listing, Workspace
from app import attribution as attr_module, learning_service

RESULTS_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data", "eval_results")

# Ground-truth planted effects (what the seeded data has).
GROUND_TRUTH: dict[tuple[str, str], float] = {
    ("benefit_led_title", "etsy"): 0.15,
    ("size_guide_in_top_bullets", "ebay"): 0.08,
    ("gift_messaging", "etsy"): 0.06,
    ("gift_messaging", "notonthehighstreet"): 0.10,
}


def _volume_band(units: int) -> str:
    if units < 20:
        return "very_low"
    if units < 50:
        return "low"
    if units < 100:
        return "medium"
    return "high"


def collect_own_estimates() -> list[dict]:
    """Collect per-seller, per-feature own attribution from sample workspaces."""
    session = get_session()
    sample_ws = session.query(Workspace).filter(Workspace.pooling_opt_in == 1).all()
    session.close()

    rows = []
    for ws in sample_ws:
        listings = get_session().query(Listing).filter(Listing.workspace_id == ws.id).all()
        get_session().close()
        for lst in listings:
            try:
                results = learning_service.attribution_for_listing(lst.id, lst.marketplace, include_sample=True)
            except Exception:
                continue
            for r in results:
                if r["own_effect"] is None:
                    continue
                for feat in r["change_features"]:
                    key_feat = feat.split(":")[0]  # strip band suffixes
                    rows.append({
                        "workspace_id": ws.id,
                        "category": ws.category,
                        "listing_id": lst.id,
                        "marketplace": r["marketplace"] or lst.marketplace,
                        "change_feature": feat,
                        "feature_base": key_feat,
                        "own_effect": r["own_effect"],
                        "sample_size": r["sample_size"],
                        "confidence": r["confidence"],
                    })
    return rows


def compute_pooled(rows: list[dict]) -> dict[tuple[str, str], float]:
    """Compute category-level pooled effects per (feature_base, marketplace)."""
    from collections import defaultdict
    agg: dict[tuple, list[dict]] = defaultdict(list)
    for r in rows:
        key = (r["feature_base"], r["marketplace"] or "")
        agg[key].append({"workspace_id": r["workspace_id"], "effect": r["own_effect"], "n": r["sample_size"]})

    pooled: dict[tuple, float] = {}
    for key, effects_list in agg.items():
        res = attr_module.aggregate_category_effect(effects_list, min_sellers=3)  # lower threshold for eval
        if res["available"]:
            pooled[key] = res["mean_effect"]
    return pooled


def evaluate(rows: list[dict], pooled: dict) -> dict:
    own_errors, pooled_errors = [], []
    own_signs, pooled_signs = [], []
    fdr_bands: dict[str, dict] = {}

    for r in rows:
        gt_key = (r["feature_base"], r["marketplace"])
        gt = GROUND_TRUTH.get(gt_key)
        if gt is None:
            continue

        own = r["own_effect"]
        pool_key = (r["feature_base"], r["marketplace"])
        adj = pooled.get(pool_key)
        if adj is None:
            # Fall back to own when no pooled available.
            adj = own

        own_err = abs(own - gt)
        adj_err = abs(adj - gt)
        own_correct = (own >= 0) == (gt >= 0)
        adj_correct = (adj >= 0) == (gt >= 0)

        own_errors.append(own_err)
        pooled_errors.append(adj_err)
        own_signs.append(own_correct)
        pooled_signs.append(adj_correct)

        band = _volume_band(r["sample_size"])
        if band not in fdr_bands:
            fdr_bands[band] = {"own_false": 0, "adj_false": 0, "n": 0}
        fdr_bands[band]["n"] += 1
        if not own_correct:
            fdr_bands[band]["own_false"] += 1
        if not adj_correct:
            fdr_bands[band]["adj_false"] += 1

    n = len(own_errors)
    if n == 0:
        return {"error": "No comparable rows (no planted-effect features found in attribution results)", "n": 0}

    fdr_summary = {
        band: {
            "own_fdr": v["own_false"] / v["n"] if v["n"] else 0,
            "adj_fdr": v["adj_false"] / v["n"] if v["n"] else 0,
            "n": v["n"],
        }
        for band, v in fdr_bands.items()
    }

    return {
        "n_comparisons": n,
        "own_data_only": {
            "mae": round(sum(own_errors) / n, 4),
            "correct_sign_rate": round(sum(own_signs) / n, 4),
        },
        "pooled_adjusted": {
            "mae": round(sum(pooled_errors) / n, 4),
            "correct_sign_rate": round(sum(pooled_signs) / n, 4),
        },
        "improvement_in_mae": round((sum(own_errors) - sum(pooled_errors)) / n, 4),
        "fdr_by_volume_band": fdr_summary,
    }


def main():
    os.makedirs(RESULTS_DIR, exist_ok=True)
    init_db()
    print("Collecting own-data attributions from sample sellers…")
    rows = collect_own_estimates()
    print(f"  {len(rows)} attribution rows collected")

    print("Computing pooled estimates…")
    pooled_raw: dict[tuple, float] = {}
    from collections import defaultdict
    from app import attribution as attr_mod
    agg2: dict[tuple, list[dict]] = defaultdict(list)
    for r in rows:
        key = (r["feature_base"], r["marketplace"] or "")
        agg2[key].append({"workspace_id": r["workspace_id"], "effect": r["own_effect"], "n": r["sample_size"]})
    for key, elist in agg2.items():
        res = attr_mod.aggregate_category_effect(elist, min_sellers=3)
        if res["available"]:
            pooled_raw[key] = res["mean_effect"]
    pooled = pooled_raw
    print(f"  {len(pooled)} pooled features computed")

    print("Evaluating against planted ground truth…")
    results = evaluate(rows, pooled)

    print("\n=== RESULTS ===")
    if "error" in results:
        print("  Error:", results["error"])
    else:
        own = results["own_data_only"]
        adj = results["pooled_adjusted"]
        print(f"  Own-data-only  — MAE: {own['mae']:.4f}, correct sign: {own['correct_sign_rate']*100:.1f}%")
        print(f"  Pooled adjusted — MAE: {adj['mae']:.4f}, correct sign: {adj['correct_sign_rate']*100:.1f}%")
        print(f"  MAE improvement from pooling: {results['improvement_in_mae']:+.4f}")
        print(f"  FDR by volume band:")
        for band, v in results.get("fdr_by_volume_band", {}).items():
            print(f"    {band}: own FDR={v['own_fdr']*100:.1f}%, adj FDR={v['adj_fdr']*100:.1f}%, n={v['n']}")

    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    out = {
        "generated_at": datetime.now().isoformat(),
        "ground_truth": {f"{k[0]}+{k[1]}": v for k, v in GROUND_TRUTH.items()},
        "n_rows": len(rows),
        "n_pooled": len(pooled),
        **results,
    }
    path = os.path.join(RESULTS_DIR, f"learning_{ts}.json")
    with open(path, "w") as f:
        json.dump(out, f, indent=2)
    print(f"\nResults saved to {path}")


if __name__ == "__main__":
    main()
