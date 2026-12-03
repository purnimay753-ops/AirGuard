"""Builds notebooks/01_eda.ipynb (kept as a script so the notebook is easy to regenerate)."""
import json
from pathlib import Path


def md(text):
    return {"cell_type": "markdown", "metadata": {}, "source": text.strip().splitlines(keepends=True)}


def code(text):
    return {"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [],
            "source": text.strip().splitlines(keepends=True)}


cells = [
    md("""
# AirGuard — Exploratory Data Analysis

> **The dataset is SYNTHETIC** (see `data/DATA_CARD.md`). The patterns below are the
> patterns we built into the generator. They are not findings about real people.

This notebook checks data quality (missing values, outliers, class balance) and shows
how the features relate to the risk class before modelling.
"""),
    code("""
import sys, json
from pathlib import Path
import pandas as pd
import matplotlib.pyplot as plt

ML_ROOT = Path.cwd().parent if Path.cwd().name == "notebooks" else Path.cwd()
sys.path.insert(0, str(ML_ROOT))
df = pd.read_csv(ML_ROOT / "data" / "synthetic_respiratory_risk.csv")
ORDER = ["low", "moderate", "high", "very_high"]
df.shape
"""),
    md("## 1. Class balance\nThe classes are imbalanced, which is why we use **macro-F1** and class weights instead of accuracy."),
    code("""
counts = df["risk_category"].value_counts().reindex(ORDER)
ax = counts.plot.bar(color=["#22c55e", "#eab308", "#f97316", "#dc2626"], title="Risk class distribution")
ax.set_ylabel("rows"); plt.show()
(counts / len(df)).round(3)
"""),
    md("## 2. Missing values\nHandled in the pipeline with median (numeric) / most-frequent (categorical) imputation."),
    code("""
missing = df.isna().mean().sort_values(ascending=False)
missing[missing > 0].mul(100).round(2).rename("% missing")
"""),
    md("## 3. Outliers\nA few PM2.5 values are simulated sensor glitches. The pipeline clips numeric features to the 0.5th–99.5th percentile of the training data."),
    code("""
fig, axes = plt.subplots(1, 2, figsize=(10, 3.5))
df["pm25"].plot.box(ax=axes[0], title="PM2.5 (raw)")
df["pm25"].clip(df["pm25"].quantile(.005), df["pm25"].quantile(.995)).plot.box(ax=axes[1], title="PM2.5 (winsorised)")
plt.tight_layout(); plt.show()
df[["pm25", "pm10", "aqi", "outdoor_hours_per_day", "age"]].describe().round(1)
"""),
    md("## 4. Environment vs risk class"),
    code("""
fig, axes = plt.subplots(1, 3, figsize=(14, 4))
for ax, col in zip(axes, ["pm25", "aqi", "outdoor_hours_per_day"]):
    df.boxplot(column=col, by="risk_category", ax=ax, positions=None, showfliers=False)
    ax.set_title(col); ax.set_xlabel("")
plt.suptitle(""); plt.tight_layout(); plt.show()
"""),
    md("## 5. Personal factors vs risk class"),
    code("""
for col in ["smoking_status", "has_asthma", "has_copd", "occupation_exposure", "gender"]:
    table = pd.crosstab(df[col], df["risk_category"], normalize="index")[ORDER].round(3)
    print(f"\\n{col} (row = share of each risk class)")
    display(table)
"""),
    md("Note that **gender** has weight 0 in the generator, but its rows still differ slightly, because gender is correlated with smoking. Correlation is not causation."),
    md("## 6. Correlation between numeric features"),
    code("""
numeric = df.select_dtypes("number")
corr = numeric.corr()
fig, ax = plt.subplots(figsize=(9, 7))
im = ax.imshow(corr, cmap="coolwarm", vmin=-1, vmax=1)
ax.set_xticks(range(len(corr)), corr.columns, rotation=90); ax.set_yticks(range(len(corr)), corr.columns)
fig.colorbar(im); plt.tight_layout(); plt.show()
"""),
    md("PM2.5, PM10, AQI, CO and NO₂ are strongly correlated (multicollinearity). This is fine for prediction, but it means individual coefficients and importances must be interpreted with care."),
    md("## 7. Training results (from `python train.py`)"),
    code("""
metrics = json.loads((ML_ROOT / "models" / "metrics.json").read_text())
pd.read_csv(ML_ROOT / "models" / "model_comparison.csv")
"""),
    code("""
from IPython.display import Image, display
display(Image(ML_ROOT / "models" / "confusion_matrix_final.png"))
display(Image(ML_ROOT / "models" / "feature_importance.png"))
"""),
]

notebook = {
    "cells": cells,
    "metadata": {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
                 "language_info": {"name": "python"}},
    "nbformat": 4,
    "nbformat_minor": 5,
}
out = Path(__file__).with_name("01_eda.ipynb")
out.write_text(json.dumps(notebook, indent=1), encoding="utf-8")
print(f"Wrote {out}")
