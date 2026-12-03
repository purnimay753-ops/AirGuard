"""Run from the ml/ directory:  python -m pytest -q"""
from __future__ import annotations

import json

import numpy as np
import pandas as pd
import pytest

from src.aqi import compute_aqi, sub_index
from src.config import load_config
from src.data import prepare_dataframe
from src.features import ENGINEERED_FEATURES, FeatureEngineer
from src.scoring import band_index, decide, risk_score
from src.synthetic import generate_dataset
from src.training import run_training

CFG = load_config()


# ---------- AQI: must match backend/tests/aqiCalculator.test.ts ----------
@pytest.mark.parametrize("pollutant,value,expected", [
    ("pm25", 30, 50), ("pm25", 60, 100), ("pm25", 75, 150), ("pm25", 30.5, 51),
    ("pm10", 175, 150), ("co", 2, 100), ("pm25", 1000, 500),
])
def test_sub_index_matches_typescript(pollutant, value, expected):
    assert sub_index(pollutant, value) == expected


def test_aqi_requires_three_pollutants_with_particulate():
    assert compute_aqi({"pm25": 50, "no2": 20}) is None
    assert compute_aqi({"no2": 20, "so2": 10, "o3": 30}) is None
    assert compute_aqi({"pm25": 75, "pm10": 120, "no2": 30, "so2": 10, "co": 0.8, "o3": 40}) == 150


# ---------- Synthetic data ----------
def test_generator_is_reproducible_and_imbalanced():
    a = generate_dataset(3000, seed=1)
    b = generate_dataset(3000, seed=1)
    assert a.equals(b)
    shares = a["risk_category"].value_counts(normalize=True)
    assert shares["low"] > shares["moderate"] > shares["high"] > shares["very_high"]
    assert 0.04 < shares["very_high"] < 0.12


def test_generator_contains_messy_data():
    df = generate_dataset(5000, seed=2)
    assert df["humidity_pct"].isna().mean() > 0.01        # missing values
    assert df["pm25"].max() > 450                         # sensor glitches exist


# ---------- Features ----------
def test_feature_engineer_adds_expected_columns():
    df = generate_dataset(50, seed=3)
    out = FeatureEngineer(binary_columns=CFG.binary, category_columns=[*CFG.ordinal, *CFG.nominal]).fit_transform(
        df[CFG.raw_feature_columns])
    for column in ENGINEERED_FEATURES:
        assert column in out.columns
    row = df.iloc[0]
    assert out["pm25_exposure"].iloc[0] == pytest.approx(row["pm25"] * row["outdoor_hours_per_day"] / 24)
    assert out["respiratory_history_count"].between(0, 4).all()


# ---------- Risk score ----------
def test_risk_score_and_bands_are_consistent():
    classes, anchors, bands = CFG.classes, CFG.anchors, CFG.bands
    one_hot = np.eye(4)
    scores = risk_score(one_hot, classes, anchors)
    assert list(scores) == [anchors[c] for c in classes]
    # a confident prediction of class k lands in band k
    assert list(band_index(scores, classes, bands)) == [0, 1, 2, 3]
    assert list(band_index(np.array([0, 30, 30.5, 60, 61, 80, 81, 100]), classes, bands)) == [0, 0, 1, 1, 2, 2, 3, 3]
    # score_band rule: category always equals the band of the displayed score
    proba = np.random.default_rng(0).dirichlet(np.ones(4), size=200)
    assert (decide(proba, "score_band", classes, anchors, bands)
            == band_index(risk_score(proba, classes, anchors), classes, bands)).all()


# ---------- Data validation ----------
def test_dataset_validation_drops_bad_rows_and_rejects_missing_columns():
    df = generate_dataset(200, seed=4)
    df.loc[0, "risk_category"] = "unknown"
    df = pd.concat([df, df.iloc[[5]]], ignore_index=True)   # one exact duplicate row
    loaded = prepare_dataframe(CFG, df)
    assert loaded.report["rows_dropped_invalid_target"] == 1
    assert loaded.report["rows_dropped_duplicates"] == 1
    assert loaded.report["rows_used"] == 199
    with pytest.raises(ValueError, match="missing required columns"):
        prepare_dataframe(CFG, df.drop(columns=["pm25"]))


# ---------- End-to-end (quick mode) ----------
def test_quick_training_produces_valid_artifacts(tmp_path):
    data = prepare_dataframe(CFG, generate_dataset(3000, seed=5))
    result = run_training(CFG, data, tmp_path, quick=True, log=lambda *_: None)

    for name in ("model.joblib", "metadata.json", "metrics.json", "model_comparison.csv", "confusion_matrix_final.png"):
        assert (tmp_path / name).exists()
    metadata = json.loads((tmp_path / "metadata.json").read_text())
    assert metadata["classes"] == CFG.classes
    assert metadata["decision_rule"] in ("argmax", "score_band")
    assert 0 <= result["metrics"]["final_model"]["test"]["f1_macro"] <= 1

    from src.inference import RiskModel
    model = RiskModel(tmp_path / "model.joblib", tmp_path / "metadata.json")
    record = generate_dataset(1, seed=6).drop(columns=["risk_category"]).iloc[0].to_dict()
    record.pop("humidity_pct")                      # missing input is imputed, not an error
    prediction = model.predict([record])[0]
    assert 0 <= prediction["risk_score"] <= 100
    assert prediction["risk_category"] in CFG.classes
    assert sum(prediction["probabilities"].values()) == pytest.approx(1, abs=1e-3)


def test_missing_categories_are_imputed_not_treated_as_unknown():
    """Regression test: missing activity_level must be filled with the most frequent value."""
    from src.preprocessing import build_pipeline
    from sklearn.linear_model import LogisticRegression
    data = prepare_dataframe(CFG, generate_dataset(2000, seed=8))
    pipe = build_pipeline(CFG, LogisticRegression(max_iter=500)).fit(data.X, data.y)
    row = data.X.iloc[[0]].copy()
    filled = row.copy()
    row["activity_level"] = np.nan
    filled["activity_level"] = pipe.named_steps["preprocess"].named_transformers_["ord"].named_steps["impute"].statistics_[0]
    assert np.allclose(pipe[:-1].transform(row), pipe[:-1].transform(filled))
