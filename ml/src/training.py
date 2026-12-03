"""
End-to-end training workflow (called by train.py and by the tests).

  1. Stratified train/test split. The TEST set is used once, at the end, for reporting.
  2. For each candidate model: grid search with stratified k-fold CV on the training set.
  3. Select the model with the best cross-validated macro-F1.
  4. On a validation split carved from the TRAINING set, choose
       - the calibration method (none / sigmoid / isotonic) with the lowest log-loss,
       - the decision rule (argmax / score_band) with the highest macro-F1.
  5. Refit the chosen configuration on the full training set.
  6. Evaluate on the test set; compute permutation importance and mutual information.
  7. Save the model and all reports.
"""
from __future__ import annotations

import hashlib
import json
import platform
import time
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.base import clone
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_selection import mutual_info_classif
from sklearn.inspection import permutation_importance
from sklearn.metrics import f1_score
from sklearn.model_selection import GridSearchCV, StratifiedKFold, train_test_split

from .config import Config
from .data import LoadedDataset
from .evaluate import (
    evaluate_model,
    evaluate_probabilities,
    plot_confusion_matrix,
    plot_feature_importance,
    plot_model_comparison,
)
from .features import ENGINEERED_FEATURES
from .models import DISPLAY_NAMES, candidate_models
from .preprocessing import build_pipeline
from .scoring import decide

CV_SCORING = ["f1_macro", "recall_macro", "precision_macro", "accuracy", "balanced_accuracy"]


def _json_default(value):
    if isinstance(value, np.integer):
        return int(value)
    if isinstance(value, np.floating):
        return float(value)
    if isinstance(value, np.ndarray):
        return value.tolist()
    raise TypeError(f"Not JSON serialisable: {type(value)}")


def _round(obj, digits: int = 4):
    if isinstance(obj, float):
        return round(obj, digits)
    if isinstance(obj, dict):
        return {k: _round(v, digits) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_round(v, digits) for v in obj]
    return obj


def _feature_schema(cfg: Config) -> dict:
    """Input contract for the inference API (Phase 4)."""
    schema = {c: {"type": "number"} for c in cfg.numeric}
    schema.update({c: {"type": "boolean"} for c in cfg.binary})
    schema.update({c: {"type": "category", "values": v} for c, v in cfg.ordinal.items()})
    schema.update({c: {"type": "category", "values": v} for c, v in cfg.nominal.items()})
    return schema


def _reference_values(cfg: Config, X: pd.DataFrame) -> dict:
    """
    A 'typical person in typical air' from the TRAINING data: median for numbers,
    0 (absent) for yes/no conditions, most common value for categories.
    Used as the baseline for per-prediction explanations.
    """
    reference: dict = {c: float(X[c].median()) for c in cfg.numeric}
    reference.update({c: 0.0 for c in cfg.binary})
    reference.update({c: str(X[c].mode(dropna=True).iloc[0]) for c in [*cfg.ordinal, *cfg.nominal]})
    reference["cough_frequency"] = 0.0
    return reference


def _with_calibration(estimator, method: str, cv):
    if method == "none":
        return clone(estimator)
    # ensemble=False: one model trained on all given data; the calibrator is fitted
    # on out-of-fold predictions, so it never sees predictions on its own training rows.
    return CalibratedClassifierCV(clone(estimator), method=method, cv=cv, ensemble=False)


def run_training(cfg: Config, data: LoadedDataset, output_dir: Path, dataset_file: Path | None = None,
                 quick: bool = False, log=print) -> dict:
    output_dir.mkdir(parents=True, exist_ok=True)
    tcfg = cfg.training
    seed = int(tcfg["random_state"])
    classes, anchors, bands = cfg.classes, cfg.anchors, cfg.bands
    started = time.time()

    # ---- 1. Split ----
    X_train, X_test, y_train, y_test = train_test_split(
        data.X, data.y, test_size=tcfg["test_size"], stratify=data.y, random_state=seed)
    log(f"Train rows: {len(X_train)}, test rows: {len(X_test)} (stratified split, test set kept untouched)")
    cv = StratifiedKFold(n_splits=2 if quick else int(tcfg["cv_folds"]), shuffle=True, random_state=seed)

    # ---- 2. Compare candidate models with cross-validation ----
    results = []
    for name, (estimator, grid) in candidate_models(seed, quick=quick).items():
        t0 = time.time()
        log(f"\n[{DISPLAY_NAMES[name]}] grid search over {grid} ...")
        search = GridSearchCV(build_pipeline(cfg, estimator), grid, scoring=CV_SCORING,
                              refit=tcfg["primary_metric"], cv=cv, n_jobs=-1, error_score="raise")
        search.fit(X_train, y_train)
        i = search.best_index_
        cv_scores = {m: {"mean": float(search.cv_results_[f"mean_test_{m}"][i]),
                         "std": float(search.cv_results_[f"std_test_{m}"][i])} for m in CV_SCORING}
        test_metrics = evaluate_model(search.best_estimator_, X_test, y_test, classes)
        log(f"  best params {search.best_params_}")
        log(f"  CV macro-F1 {cv_scores['f1_macro']['mean']:.3f} ± {cv_scores['f1_macro']['std']:.3f} | "
            f"test macro-F1 {test_metrics['f1_macro']:.3f} | {time.time() - t0:.0f}s")
        results.append({"name": name, "display_name": DISPLAY_NAMES[name], "best_params": search.best_params_,
                        "cv": cv_scores, "test": test_metrics, "estimator": search.best_estimator_})

    # ---- 3. Select by cross-validated metric only ----
    best = max(results, key=lambda r: r["cv"][tcfg["primary_metric"]]["mean"])
    log(f"\nSelected: {best['display_name']} (highest CV {tcfg['primary_metric']})")

    # ---- 4. Choose calibration and decision rule on a validation split of the TRAINING data ----
    X_fit, X_val, y_fit, y_val = train_test_split(
        X_train, y_train, test_size=tcfg["validation_size"], stratify=y_train, random_state=seed)
    calib_cv = StratifiedKFold(n_splits=2 if quick else 5, shuffle=True, random_state=seed)
    validation: dict[str, dict] = {}
    for method in tcfg["calibration_options"]:
        model = _with_calibration(best["estimator"], method, calib_cv).fit(X_fit, y_fit)
        proba = model.predict_proba(X_val)
        validation[method] = {rule: evaluate_probabilities(proba, y_val, classes, rule, anchors, bands)
                              for rule in tcfg["decision_rule_options"]}
        log(f"  validation | calibration={method:<8} log-loss {validation[method]['argmax']['log_loss']:.4f} | " +
            " | ".join(f"{rule} macro-F1 {m['f1_macro']:.3f}, off-by-2+ {m['off_by_two_or_more_rate']:.1%}"
                       for rule, m in validation[method].items()))

    calibration = min(validation, key=lambda m: validation[m]["argmax"]["log_loss"])
    decision_rule = max(validation[calibration], key=lambda r: validation[calibration][r]["f1_macro"])
    log(f"Chosen: calibration = {calibration}, decision rule = {decision_rule}")

    # ---- 5. Refit on the full training set ----
    final_model = _with_calibration(best["estimator"], calibration, calib_cv).fit(X_train, y_train)

    # ---- 6. Test-set evaluation (reported once) ----
    final_metrics = evaluate_model(final_model, X_test, y_test, classes, decision_rule, anchors, bands)
    argmax_metrics = evaluate_model(final_model, X_test, y_test, classes, "argmax", anchors, bands)
    log(f"Test: macro-F1 {final_metrics['f1_macro']:.3f} with {decision_rule} "
        f"(argmax would give {argmax_metrics['f1_macro']:.3f})")

    log("Computing permutation importance on the test set ...")
    def rule_f1(estimator, X, y):  # scores with the SAME decision rule the app uses
        return f1_score(y, decide(estimator.predict_proba(X), decision_rule, classes, anchors, bands), average="macro")

    perm = permutation_importance(final_model, X_test, y_test, scoring=rule_f1,
                                  n_repeats=2 if quick else 5, random_state=seed, n_jobs=-1)
    importances = sorted(
        [{"feature": c, "mean": float(m), "std": float(s)}
         for c, m, s in zip(X_test.columns, perm.importances_mean, perm.importances_std)],
        key=lambda d: d["mean"], reverse=True)

    # Mutual information between each preprocessed feature and the class (feature-selection report)
    prep = clone(best["estimator"][:-1]).fit(X_train, y_train)
    mi = mutual_info_classif(prep.transform(X_train), y_train, random_state=seed)
    mutual_information = sorted([{"feature": str(n), "mi": float(v)} for n, v in zip(prep.get_feature_names_out(), mi)],
                                key=lambda d: d["mi"], reverse=True)
    negligible = [d["feature"] for d in importances if d["mean"] <= 0.001]

    # ---- 7. Save artifacts ----
    trained_at = datetime.now(timezone.utc)
    version = f"rsk-{trained_at:%Y%m%d-%H%M}-{best['name'].split('_')[0]}"
    joblib.dump(final_model, output_dir / "model.joblib", compress=3)

    for r in results:
        plot_confusion_matrix(r["test"]["confusion_matrix"], classes, f"{r['display_name']}",
                              output_dir / f"confusion_matrix_{r['name']}.png")
    plot_confusion_matrix(final_metrics["confusion_matrix"], classes,
                          f"Final: {best['display_name']}\n(calibration={calibration}, rule={decision_rule})",
                          output_dir / "confusion_matrix_final.png")
    plot_feature_importance(importances, output_dir / "feature_importance.png")
    plot_model_comparison(results, output_dir / "model_comparison.png")

    comparison = pd.DataFrame([{
        "model": r["display_name"],
        "cv_f1_macro_mean": r["cv"]["f1_macro"]["mean"], "cv_f1_macro_std": r["cv"]["f1_macro"]["std"],
        "test_accuracy": r["test"]["accuracy"], "test_balanced_accuracy": r["test"]["balanced_accuracy"],
        "test_precision_macro": r["test"]["precision_macro"], "test_recall_macro": r["test"]["recall_macro"],
        "test_f1_macro": r["test"]["f1_macro"], "test_roc_auc_ovr": r["test"]["roc_auc_ovr_macro"],
        "test_recall_very_high": r["test"]["per_class"]["very_high"]["recall"],
        "selected": r is best,
    } for r in results]).round(4)
    comparison.to_csv(output_dir / "model_comparison.csv", index=False)

    dataset_hash = hashlib.sha256(dataset_file.read_bytes()).hexdigest()[:16] if dataset_file else None
    metrics = _round({
        "model_version": version,
        "selected_model": best["name"],
        "selection_rule": f"highest cross-validated {tcfg['primary_metric']} ({cv.n_splits}-fold stratified)",
        "dataset": data.report,
        "split": {"train_rows": len(X_train), "test_rows": len(X_test), "validation_rows": len(X_val)},
        "candidates": [{k: v for k, v in r.items() if k != "estimator"} for r in results],
        "validation_choices": {
            "calibration": calibration, "decision_rule": decision_rule,
            "results": {m: {r: {k: v[k] for k in ("log_loss", "brier_score", "f1_macro", "off_by_two_or_more_rate")}
                            for r, v in rules.items()} for m, rules in validation.items()},
        },
        "final_model": {"calibration": calibration, "decision_rule": decision_rule,
                        "test": final_metrics, "test_with_argmax_rule": argmax_metrics},
        "permutation_importance": importances,
        "mutual_information": mutual_information,
        "negligible_features": negligible,
        "training_seconds": round(time.time() - started, 1),
    })
    (output_dir / "metrics.json").write_text(json.dumps(metrics, indent=2, default=_json_default), encoding="utf-8")

    metadata = {
        "model_version": version,
        "algorithm": best["display_name"],
        "algorithm_key": best["name"],
        "best_params": best["best_params"],
        "calibration": calibration,
        "decision_rule": decision_rule,
        "classes": classes,
        "risk_score": {"anchors": anchors, "bands": bands},
        "feature_schema": _feature_schema(cfg),
        "raw_feature_order": cfg.raw_feature_columns,
        "reference_values": _reference_values(cfg, X_train),
        "engineered_features": ENGINEERED_FEATURES,
        "dataset": {"name": cfg.dataset["name"], "synthetic": bool(cfg.dataset.get("synthetic")),
                    "rows_used": data.report["rows_used"], "sha256_prefix": dataset_hash},
        "test_metrics_summary": _round({k: final_metrics[k] for k in
                                        ("accuracy", "balanced_accuracy", "f1_macro", "recall_macro",
                                         "roc_auc_ovr_macro", "off_by_two_or_more_rate")}),
        "trained_at": trained_at.isoformat(),
        "environment": {"python": platform.python_version(), "scikit_learn": sklearn.__version__},
    }
    (output_dir / "metadata.json").write_text(json.dumps(metadata, indent=2, default=_json_default), encoding="utf-8")

    log(f"\nSaved model {version} to {output_dir} "
        f"({(output_dir / 'model.joblib').stat().st_size / 1e6:.1f} MB) in {time.time() - started:.0f}s")
    return {"metrics": metrics, "metadata": metadata, "comparison": comparison}
