"""
Export the trained pipeline as plain JSON so the Node.js backend can run it
without Python (needed for serverless hosting such as Vercel, where the
scikit-learn stack is too large to deploy).

Supported: Pipeline[FeatureEngineer → ColumnTransformer → VarianceThreshold →
LogisticRegression] with calibration "none". For any other model the export
stops with a clear error instead of producing something that behaves differently.

The export also writes a PARITY FIXTURE: a few hundred inputs with the exact
Python outputs. The backend test suite checks that its TypeScript
implementation reproduces them.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

from .config import METADATA_PATH, METRICS_PATH, ML_ROOT, MODEL_PATH, Config
from .explain import COUGH_LABELS, FACTOR_GROUPS, METHOD, MIN_LOG_ODDS, NOTE, REFERENCE_DESCRIPTION
from .features import ENGINEERED_FEATURES
from .inference import RiskModel
from .model_card import build_model_card

BACKEND_DIR = ML_ROOT.parent / "backend"
DEFAULT_MODEL_OUT = BACKEND_DIR / "src" / "ml" / "riskModel.json"
DEFAULT_FIXTURE_OUT = BACKEND_DIR / "tests" / "fixtures" / "riskModelParity.json"
SERVING_NOTE = ("Exported Logistic Regression served by the Node.js backend (riskModel.json). "
                "Trained offline with the Python scikit-learn pipeline; parity is verified by automated tests.")


class ExportError(RuntimeError):
    pass


def _floats(values) -> list:
    return [float(v) for v in np.asarray(values, dtype=float).ravel()]


def _clean(value):
    """JSON-safe value (NaN → None, numpy → python)."""
    if isinstance(value, (float, np.floating)):
        return None if math.isnan(value) else float(value)
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.bool_,)):
        return bool(value)
    return value


def build_export(cfg: Config, model, metadata: dict, metrics: dict) -> dict:
    if not isinstance(model, Pipeline):
        raise ExportError(f"Only an uncalibrated pipeline can be exported (calibration = {metadata.get('calibration')}). "
                          "Set calibration_options: [\"none\"] in dataset_config.yaml or serve the model with the Python API.")
    clf = model.named_steps["clf"]
    if not isinstance(clf, LogisticRegression):
        raise ExportError(f"Only Logistic Regression can be exported, but the selected model is {type(clf).__name__}. "
                          "Serve it with the Python API (ML_PROVIDER=remote) instead.")

    ct = model.named_steps["preprocess"]
    blocks = {name: (transformer, list(columns)) for name, transformer, columns in ct.transformers_ if name != "remainder"}

    num, num_cols = blocks["num"]
    bin_imputer, bin_cols = blocks["bin"]
    ord_pipe, ord_cols = blocks["ord"]
    nom_pipe, nom_cols = blocks["nom"]

    names = list(ct.get_feature_names_out())
    support = model.named_steps["select"].get_support()
    if len(names) != len(support) or clf.coef_.shape[1] != int(support.sum()):
        raise ExportError("Unexpected feature layout; refusing to export.")

    return {
        "format": "airguard-linear-v1",
        "model_version": metadata["model_version"],
        "algorithm": metadata["algorithm"],
        "classes": metadata["classes"],
        "decision_rule": metadata["decision_rule"],
        "risk_score": metadata["risk_score"],
        "reference_values": metadata["reference_values"],
        "raw_features": cfg.raw_feature_columns,
        "engineered_features": list(ENGINEERED_FEATURES),
        "numeric": {
            "columns": num_cols,
            "lower": _floats(num.named_steps["outliers"].lower_bounds_),
            "upper": _floats(num.named_steps["outliers"].upper_bounds_),
            "median": _floats(num.named_steps["impute"].statistics_),
            "mean": _floats(num.named_steps["scale"].mean_),
            "scale": _floats(num.named_steps["scale"].scale_),
        },
        "binary": {"columns": bin_cols, "fill": _floats(bin_imputer.statistics_)},
        "ordinal": [{
            "column": col,
            "fill": str(ord_pipe.named_steps["impute"].statistics_[i]),
            "categories": [str(c) for c in ord_pipe.named_steps["encode"].categories_[i]],
            "mean": float(ord_pipe.named_steps["scale"].mean_[i]),
            "scale": float(ord_pipe.named_steps["scale"].scale_[i]),
        } for i, col in enumerate(ord_cols)],
        "nominal": [{
            "column": col,
            "fill": str(nom_pipe.named_steps["impute"].statistics_[i]),
            "categories": [str(c) for c in nom_pipe.named_steps["encode"].categories_[i]],
        } for i, col in enumerate(nom_cols)],
        "output_features": names,
        "selected": [bool(s) for s in support],
        "coefficients": [_floats(row) for row in clf.coef_],
        "intercepts": _floats(clf.intercept_),
        "explanation": {
            "groups": [{"key": k, "label": label, "columns": cols, "unit": unit} for k, label, cols, unit in FACTOR_GROUPS],
            "min_log_odds": MIN_LOG_ODDS,
            "top_k": 6,
            "method": METHOD,
            "reference_description": REFERENCE_DESCRIPTION,
            "note": NOTE,
            "cough_labels": {str(k): v for k, v in COUGH_LABELS.items()},
        },
        "model_card": build_model_card(metadata, metrics, serving=SERVING_NOTE),
    }


def build_parity_fixture(cfg: Config, risk_model: RiskModel, n_rows: int = 300, n_explained: int = 30) -> dict:
    """Inputs (with real missing values and outliers) plus the exact Python outputs."""
    data = pd.read_csv(ML_ROOT / cfg.dataset["path"]).sample(n=n_rows, random_state=7)
    records = [{c: _clean(v) for c, v in row.items() if c in cfg.raw_feature_columns}
               for row in data.to_dict(orient="records")]
    # Edge cases: everything optional missing, unknown gender category, extreme values.
    records.append({**records[0], **{c: None for c in ("pm10", "no2", "so2", "co", "o3", "temperature_c",
                                                       "humidity_pct", "wind_speed_ms", "aqi", "activity_level")}})
    records.append({**records[1], "gender": "prefer_not_to_say", "pm25": 950.0, "wind_speed_ms": 0.0})

    cases = []
    for i, record in enumerate(records):
        if i < n_explained or i >= len(records) - 2:
            result = risk_model.predict_with_explanation(record)
        else:
            result = risk_model.predict([record])[0]
        frame = risk_model.to_frame([record])
        proba = risk_model.model.predict_proba(frame)[0]
        cases.append({"input": record, "probabilities": _floats(proba), "expected": result})
    return {"model_version": risk_model.version, "cases": cases}


def export_model(cfg: Config, model_out: Path = DEFAULT_MODEL_OUT, fixture_out: Path = DEFAULT_FIXTURE_OUT, log=print) -> dict:
    model = joblib.load(MODEL_PATH)
    metadata = json.loads(Path(METADATA_PATH).read_text(encoding="utf-8"))
    metrics = json.loads(Path(METRICS_PATH).read_text(encoding="utf-8"))
    payload = build_export(cfg, model, metadata, metrics)

    model_out.parent.mkdir(parents=True, exist_ok=True)
    model_out.write_text(json.dumps(payload, indent=1), encoding="utf-8")
    fixture = build_parity_fixture(cfg, RiskModel())
    fixture_out.parent.mkdir(parents=True, exist_ok=True)
    fixture_out.write_text(json.dumps(fixture), encoding="utf-8")

    log(f"Exported {payload['model_version']} → {model_out} ({model_out.stat().st_size / 1e3:.0f} KB)")
    log(f"Parity fixture with {len(fixture['cases'])} cases → {fixture_out}")
    return payload
