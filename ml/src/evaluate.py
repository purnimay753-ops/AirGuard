"""Metrics and plots. Everything reported is computed here — nothing is hard-coded."""
from __future__ import annotations

from pathlib import Path

import matplotlib

matplotlib.use("Agg")  # no display needed
import matplotlib.pyplot as plt
import numpy as np
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    log_loss,
    precision_score,
    recall_score,
    roc_auc_score,
)

from .scoring import decide


def multiclass_brier(y: np.ndarray, proba: np.ndarray) -> float:
    onehot = np.eye(proba.shape[1])[y]
    return float(np.mean(np.sum((proba - onehot) ** 2, axis=1)))


def evaluate_model(model, X, y: np.ndarray, classes: list[str], rule: str = "argmax",
                   anchors: dict[str, float] | None = None, bands: dict[str, list[int]] | None = None) -> dict:
    proba = model.predict_proba(X)
    return evaluate_probabilities(proba, y, classes, rule, anchors, bands)


def evaluate_probabilities(proba: np.ndarray, y: np.ndarray, classes: list[str], rule: str = "argmax",
                           anchors: dict[str, float] | None = None, bands: dict[str, list[int]] | None = None) -> dict:
    pred = decide(proba, rule, classes, anchors or {}, bands or {})
    labels = list(range(len(classes)))
    report = classification_report(y, pred, labels=labels, target_names=classes, output_dict=True, zero_division=0)
    return {
        "decision_rule": rule,
        # Ordinal error: predicting "low" for a true "high" is worse than an adjacent mistake.
        "off_by_two_or_more_rate": float(np.mean(np.abs(pred - y) >= 2)),
        "accuracy": accuracy_score(y, pred),
        "balanced_accuracy": balanced_accuracy_score(y, pred),
        "precision_macro": precision_score(y, pred, average="macro", zero_division=0),
        "recall_macro": recall_score(y, pred, average="macro", zero_division=0),
        "f1_macro": f1_score(y, pred, average="macro", zero_division=0),
        "f1_weighted": f1_score(y, pred, average="weighted", zero_division=0),
        "roc_auc_ovr_macro": roc_auc_score(y, proba, multi_class="ovr", average="macro", labels=labels),
        "log_loss": log_loss(y, proba, labels=labels),
        "brier_score": multiclass_brier(y, proba),
        "per_class": {c: {k: report[c][k] for k in ("precision", "recall", "f1-score", "support")} for c in classes},
        "confusion_matrix": confusion_matrix(y, pred, labels=labels).tolist(),
    }


def plot_confusion_matrix(matrix: list[list[int]], classes: list[str], title: str, path: Path) -> None:
    cm = np.array(matrix)
    normalised = cm / cm.sum(axis=1, keepdims=True).clip(min=1)
    fig, ax = plt.subplots(figsize=(5.6, 4.8))
    image = ax.imshow(normalised, cmap="Blues", vmin=0, vmax=1)
    ax.set_xticks(range(len(classes)), labels=classes, rotation=30, ha="right")
    ax.set_yticks(range(len(classes)), labels=classes)
    ax.set_xlabel("Predicted class")
    ax.set_ylabel("True class")
    ax.set_title(title, fontsize=11)
    for i in range(cm.shape[0]):
        for j in range(cm.shape[1]):
            ax.text(j, i, f"{cm[i, j]}\n({normalised[i, j]:.0%})", ha="center", va="center", fontsize=8,
                    color="white" if normalised[i, j] > 0.55 else "black")
    fig.colorbar(image, ax=ax, fraction=0.046, label="Row-normalised (recall)")
    fig.tight_layout()
    fig.savefig(path, dpi=130)
    plt.close(fig)


def plot_feature_importance(importances: list[dict], path: Path, top: int = 15) -> None:
    items = sorted(importances, key=lambda d: d["mean"], reverse=True)[:top][::-1]
    fig, ax = plt.subplots(figsize=(7, 5.5))
    ax.barh([d["feature"] for d in items], [d["mean"] for d in items], xerr=[d["std"] for d in items], color="#3b82f6")
    ax.set_xlabel("Drop in macro-F1 when the feature is shuffled")
    ax.set_title("Permutation importance (test set)", fontsize=11)
    fig.tight_layout()
    fig.savefig(path, dpi=130)
    plt.close(fig)


def plot_model_comparison(rows: list[dict], path: Path) -> None:
    metrics = ["accuracy", "balanced_accuracy", "f1_macro", "recall_macro", "roc_auc_ovr_macro"]
    x = np.arange(len(metrics))
    width = 0.8 / len(rows)
    fig, ax = plt.subplots(figsize=(8.5, 4.5))
    for i, row in enumerate(rows):
        ax.bar(x + i * width, [row["test"][m] for m in metrics], width, label=row["display_name"])
    ax.set_xticks(x + width * (len(rows) - 1) / 2, labels=[m.replace("_", "\n") for m in metrics], fontsize=8)
    ax.set_ylim(0, 1)
    ax.set_title("Model comparison on the held-out test set", fontsize=11)
    ax.legend(fontsize=8, loc="lower right")
    fig.tight_layout()
    fig.savefig(path, dpi=130)
    plt.close(fig)
