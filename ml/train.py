"""
Train the AirGuard respiratory-risk model.

    python train.py                        # uses dataset_config.yaml
    python train.py --data data/other.csv  # a different CSV with the same columns
    python train.py --quick                # fast smoke test (small grids, 2 folds)

Outputs (ml/models/): model.joblib, metadata.json, metrics.json,
model_comparison.csv, confusion_matrix_*.png, feature_importance.png, model_comparison.png
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import pandas as pd

from src.config import DEFAULT_CONFIG_PATH, ML_ROOT, MODELS_DIR, load_config
from src.data import load_dataset
from src.export import ExportError, export_model
from src.training import run_training


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")  # Windows consoles default to cp1252
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--config", default=str(DEFAULT_CONFIG_PATH))
    parser.add_argument("--data", help="CSV path (overrides dataset.path in the config)")
    parser.add_argument("--out", default=str(MODELS_DIR))
    parser.add_argument("--quick", action="store_true", help="small grids / 2 folds for a quick check")
    args = parser.parse_args()

    cfg = load_config(args.config)
    data_path = Path(args.data) if args.data else ML_ROOT / cfg.dataset["path"]
    data = load_dataset(cfg, data_path)

    print(f"Dataset: {cfg.dataset['name']}{'  [SYNTHETIC]' if cfg.dataset.get('synthetic') else ''}")
    print(f"Rows used: {data.report['rows_used']} (dropped: {data.report['rows_dropped_invalid_target']} invalid target, "
          f"{data.report['rows_dropped_duplicates']} duplicates)")
    print(f"Class counts: {data.report['class_counts']}")

    result = run_training(cfg, data, Path(args.out), dataset_file=data_path, quick=args.quick)

    print("\n=== Model comparison (test set; selection used CV only) ===")
    with pd.option_context("display.width", 200, "display.max_columns", 20):
        print(result["comparison"].to_string(index=False))

    final = result["metrics"]["final_model"]["test"]
    meta = result["metadata"]
    print(f"\n=== Final model: {meta['algorithm']} (calibration={meta['calibration']}, "
          f"decision rule={meta['decision_rule']}) — held-out test set ===")
    print(f"accuracy {final['accuracy']:.3f} | balanced acc {final['balanced_accuracy']:.3f} | "
          f"macro-F1 {final['f1_macro']:.3f} | ROC-AUC (OvR) {final['roc_auc_ovr_macro']:.3f} | "
          f"off by 2+ classes {final['off_by_two_or_more_rate']:.1%}")
    for name, m in final["per_class"].items():
        print(f"  {name:<10} precision {m['precision']:.3f}  recall {m['recall']:.3f}  f1 {m['f1-score']:.3f}  (n={int(m['support'])})")
    print("Top features:", ", ".join(d["feature"] for d in result["metrics"]["permutation_importance"][:8]))
    if result["metrics"]["negligible_features"]:
        print("Negligible features (candidates to drop):", ", ".join(result["metrics"]["negligible_features"]))

    # Export for the Node.js backend (only when training into the default models/ folder)
    if Path(args.out).resolve() == MODELS_DIR.resolve():
        print()
        try:
            export_model(cfg)
        except ExportError as err:
            print(f"Export for the Node.js backend skipped: {err}")


if __name__ == "__main__":
    main()
