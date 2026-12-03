# AirGuard — ML component

Respiratory-risk estimation model: **model-estimated risk, not a medical diagnosis.**

> The training data is **synthetic** — read [`data/DATA_CARD.md`](data/DATA_CARD.md) first.

## Setup

```bash
cd ml
python -m venv .venv
# Windows:  .venv\Scripts\activate      macOS/Linux:  source .venv/bin/activate
pip install -r requirements-dev.txt
```

## Workflow

```bash
python generate_data.py    # 1. create data/synthetic_respiratory_risk.csv (deterministic, seed 42)
python train.py            # 2. train, compare, select, evaluate, save → models/   (~1.5 min)
python predict.py          # 3. try the saved model on an example person
python -m pytest -q        # 4. tests (AQI parity with backend, data, features, end-to-end)
```

`python train.py --quick` runs a fast smoke test. `python train.py --data other.csv` trains on a different file.

## Pipeline

```
raw input (25 columns)
 → FeatureEngineer      +7 derived features (dose, symptom score, history count, …)
 → ColumnTransformer    numeric: winsorise → median-impute → standardise
                        binary: most-frequent impute
                        activity_level: impute → ordinal encode → standardise
                        gender/smoking/occupation: impute → one-hot
 → VarianceThreshold    drop constant columns
 → classifier           Logistic Regression | Random Forest | HistGradientBoosting
```

All of this is ONE scikit-learn `Pipeline` saved in `models/model.joblib`, so training and
serving always transform data in exactly the same way.

**Model selection:** the model with the highest **5-fold cross-validated macro-F1** wins.
The test set is never used for any choice.

**Validation choices** (on 20 % of the training set):
- **Calibration:** none / sigmoid / isotonic. The lowest log-loss wins.
- **Decision rule:** `argmax` (the most probable class) or `score_band` (the band containing the expected 0–100 score). The higher macro-F1 wins.

## Current results (synthetic data, held-out test set of 4,000 rows)

These numbers come from `models/metrics.json`. Re-running `train.py` regenerates them.

| Model | CV macro-F1 | Test macro-F1 | Test ROC-AUC (OvR) | Recall *very_high* |
|---|---|---|---|---|
| **Logistic Regression** ✅ | **0.656 ± 0.006** | 0.659 | 0.883 | 0.801 |
| Random Forest | 0.640 ± 0.006 | 0.643 | 0.876 | 0.696 |
| Gradient Boosting (Hist) | 0.648 ± 0.012 | 0.644 | 0.879 | 0.749 |

Final model: Logistic Regression (C = 100), calibration = **none** (calibrating made log-loss
worse on validation), decision rule = **score_band**. On the test set: macro-F1 **0.666**,
accuracy 0.672, balanced accuracy 0.675, and **0.9 %** of cases off by two or more classes.

**Why did Logistic Regression win?** The synthetic risk is built as a weighted sum of
factors (log-scale pollutant terms plus a few interactions). That is exactly the shape a linear
model on log-odds can represent, so the extra flexibility of tree ensembles adds variance without
adding signal. On real data with more complex interactions the ranking could change, and the
pipeline would pick that up automatically.

**Why is accuracy only about 0.67?** The labels include deliberate noise (latent noise plus 4 %
label flips), and neighbouring classes overlap. Almost every error is between adjacent classes
(see `models/confusion_matrix_final.png`). A model that scored 0.99 on this data would be suspicious.

## Artifacts (`models/`)

| File | Content |
|---|---|
| `model.joblib` | full pipeline (preprocessing + model) |
| `metadata.json` | version, classes, decision rule, score anchors/bands, input schema |
| `metrics.json` | CV and test metrics for every model, validation choices, permutation importance, mutual information |
| `model_comparison.csv/.png` | comparison table/chart |
| `confusion_matrix_*.png` | per model and final |
| `feature_importance.png` | permutation importance (drop in macro-F1 when a feature is shuffled) |
