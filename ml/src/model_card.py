"""Builds the model-card payload shown on the Analytics page (used by the API and the export)."""
from __future__ import annotations


def build_model_card(meta: dict, metrics: dict, serving: str) -> dict:
    final = metrics["final_model"]
    return {
        "model_version": meta["model_version"],
        "algorithm": meta["algorithm"],
        "best_params": meta["best_params"],
        "calibration": meta["calibration"],
        "decision_rule": meta["decision_rule"],
        "trained_at": meta["trained_at"],
        "classes": meta["classes"],
        "risk_score": meta["risk_score"],
        "serving": serving,
        "dataset": {**meta["dataset"], "cleaning_report": metrics["dataset"]},
        "selection_rule": metrics["selection_rule"],
        "comparison": [{
            "name": c["name"],
            "display_name": c["display_name"],
            "selected": c["name"] == metrics["selected_model"],
            "cv_f1_macro": c["cv"]["f1_macro"],
            "test": {k: c["test"][k] for k in ("accuracy", "balanced_accuracy", "precision_macro", "recall_macro",
                                               "f1_macro", "roc_auc_ovr_macro", "off_by_two_or_more_rate")},
            "test_recall_very_high": c["test"]["per_class"]["very_high"]["recall"],
        } for c in metrics["candidates"]],
        "validation_choices": metrics["validation_choices"],
        "final_test_metrics": final["test"],
        "permutation_importance": metrics["permutation_importance"][:15],
        "engineered_features": meta["engineered_features"],
        "limitations": [
            "Trained on SYNTHETIC data generated from assumed relationships (see DATA_CARD.md); "
            "it reflects those assumptions, not clinical evidence.",
            "Estimates risk categories; it does not detect or diagnose any disease.",
            "Live pollutant inputs come from an atmospheric model, not a personal exposure monitor.",
        ],
    }
