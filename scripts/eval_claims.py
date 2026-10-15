#!/usr/bin/env python3
"""
Evaluate claim-verification precision and recall against labelled examples.

Usage:
    venv/bin/python scripts/eval_claims.py

Reads:  tests/eval/claims_eval.jsonl
Writes: data/eval_results/claims_<timestamp>.json

Each example drives the PURE claim-logic functions only (no LLM calls at eval
time — the llm_results field in the JSONL records what the LLM would return,
so we can measure the full pipeline deterministically).

Metrics per claim type and overall:
  precision = TP / (TP + FP)
  recall    = TP / (TP + FN)
  f1        = 2 * precision * recall / (precision + recall)
"""
from __future__ import annotations

import json
import os
import sys
from collections import defaultdict
from datetime import date, datetime

# Make sure we can import from the project root.
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from app.claim_logic import (
    claim_status_from_candidates,
    select_candidates,
)
from app.prompts import PROMPT_VERSIONS

EVAL_FILE = os.path.join(os.path.dirname(os.path.dirname(__file__)),
                         "tests", "eval", "claims_eval.jsonl")
RESULTS_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)),
                           "data", "eval_results")


def load_examples() -> list[dict]:
    examples = []
    with open(EVAL_FILE, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                examples.append(json.loads(line))
    return examples


def run_pipeline(example: dict) -> str:
    """Run the pure pipeline over one eval example. Returns predicted status."""
    claim_type = example["claim_type"]
    evidence = example["evidence"]
    llm_results = example["llm_results"]

    # Normalise date strings to date objects so the pure functions work.
    def _parse_date(v):
        if v is None:
            return None
        if isinstance(v, date):
            return v
        try:
            return date.fromisoformat(str(v)[:10])
        except Exception:
            return None

    normalised = [
        {**doc, "expires_on": _parse_date(doc.get("expires_on"))}
        for doc in evidence
    ]

    candidates = select_candidates(claim_type, normalised, today=date.today())
    return claim_status_from_candidates(candidates, llm_results)


def compute_metrics(results: list[dict]) -> dict:
    """
    Compute per-type and overall precision, recall, F1.
    Treat 'supported' as the positive class for binary metrics.
    For multi-class, we use macro average.
    """
    by_type: dict[str, dict[str, int]] = defaultdict(
        lambda: {"tp": 0, "fp": 0, "fn": 0, "tn": 0, "n": 0}
    )
    all_labels = ["supported", "needs_confirmation", "unsupported"]

    for r in results:
        ct = r["claim_type"]
        expected = r["expected_status"]
        predicted = r["predicted_status"]
        by_type[ct]["n"] += 1

        for label in all_labels:
            exp_pos = expected == label
            pred_pos = predicted == label
            if exp_pos and pred_pos:
                by_type[ct]["tp"] += 1
            elif not exp_pos and pred_pos:
                by_type[ct]["fp"] += 1
            elif exp_pos and not pred_pos:
                by_type[ct]["fn"] += 1

    type_metrics = {}
    total_tp = total_fp = total_fn = 0
    for ct, counts in by_type.items():
        tp, fp, fn = counts["tp"], counts["fp"], counts["fn"]
        total_tp += tp
        total_fp += fp
        total_fn += fn
        precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (2 * precision * recall / (precision + recall)
               if (precision + recall) > 0 else 0.0)
        type_metrics[ct] = {
            "precision": round(precision, 4),
            "recall": round(recall, 4),
            "f1": round(f1, 4),
            "n": counts["n"],
        }

    overall_p = total_tp / (total_tp + total_fp) if (total_tp + total_fp) > 0 else 0.0
    overall_r = total_tp / (total_tp + total_fn) if (total_tp + total_fn) > 0 else 0.0
    overall_f1 = (2 * overall_p * overall_r / (overall_p + overall_r)
                  if (overall_p + overall_r) > 0 else 0.0)

    # Exact-match accuracy (predicted == expected).
    exact = sum(1 for r in results if r["predicted_status"] == r["expected_status"])

    return {
        "overall": {
            "precision": round(overall_p, 4),
            "recall": round(overall_r, 4),
            "f1": round(overall_f1, 4),
            "exact_match_accuracy": round(exact / len(results), 4) if results else 0.0,
            "n": len(results),
        },
        "by_type": type_metrics,
    }


def main():
    os.makedirs(RESULTS_DIR, exist_ok=True)
    examples = load_examples()
    print(f"Loaded {len(examples)} eval examples from {EVAL_FILE}")

    results = []
    errors = []
    for ex in examples:
        try:
            predicted = run_pipeline(ex)
            results.append({
                "id": ex["id"],
                "claim_type": ex["claim_type"],
                "expected_status": ex["expected_status"],
                "predicted_status": predicted,
                "correct": predicted == ex["expected_status"],
                "notes": ex.get("notes", ""),
            })
        except Exception as e:
            errors.append({"id": ex["id"], "error": str(e)})

    metrics = compute_metrics(results)

    # Print summary.
    print("\n=== OVERALL ===")
    for k, v in metrics["overall"].items():
        pct = f"{v*100:.1f}%" if isinstance(v, float) else str(v)
        print(f"  {k}: {pct}")

    print("\n=== BY CLAIM TYPE ===")
    for ct, m in sorted(metrics["by_type"].items()):
        print(f"  {ct:<35} precision={m['precision']*100:.1f}%  "
              f"recall={m['recall']*100:.1f}%  f1={m['f1']*100:.1f}%  n={m['n']}")

    if errors:
        print(f"\n{len(errors)} errors:")
        for e in errors:
            print(f"  id={e['id']}: {e['error']}")

    # Save results.
    ts = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
    out_path = os.path.join(RESULTS_DIR, f"claims_{ts}.json")
    output = {
        "generated_at": datetime.utcnow().isoformat(),
        "eval_file": EVAL_FILE,
        "prompt_versions": dict(PROMPT_VERSIONS),
        "n_examples": len(examples),
        "n_errors": len(errors),
        **metrics,
        "per_example": results,
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(output, f, indent=2)
    print(f"\nResults saved to {out_path}")


if __name__ == "__main__":
    main()
