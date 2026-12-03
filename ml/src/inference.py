"""Loads the trained model and produces risk estimates for new inputs."""
from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from .config import METADATA_PATH, MODEL_PATH
from .explain import explain_prediction
from .scoring import decide, risk_score


class RiskModel:
    def __init__(self, model_path: Path = MODEL_PATH, metadata_path: Path = METADATA_PATH):
        if not model_path.exists():
            raise FileNotFoundError(f"No trained model at {model_path}. Run `python train.py` first.")
        self.model = joblib.load(model_path)
        self.metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
        self.classes: list[str] = self.metadata["classes"]
        self.anchors: dict[str, float] = self.metadata["risk_score"]["anchors"]
        self.bands: dict[str, list[int]] = self.metadata["risk_score"]["bands"]
        self.decision_rule: str = self.metadata["decision_rule"]
        self.columns: list[str] = self.metadata["raw_feature_order"]
        self.version: str = self.metadata["model_version"]

    def to_frame(self, records: list[dict]) -> pd.DataFrame:
        """Missing keys become NaN and are imputed by the pipeline, exactly as in training."""
        frame = pd.DataFrame([{c: r.get(c, np.nan) for c in self.columns} for r in records], columns=self.columns)
        for column, spec in self.metadata["feature_schema"].items():
            if spec["type"] == "boolean":
                frame[column] = frame[column].map(lambda v: np.nan if v is None or v != v else float(bool(v)))
            elif spec["type"] == "number":
                frame[column] = pd.to_numeric(frame[column], errors="coerce")
        return frame

    def predict_with_explanation(self, record: dict, top_k: int = 6) -> dict:
        result = self.predict([record])[0]
        result["explanation"] = explain_prediction(
            self.model, self.classes, self.anchors, self.metadata["reference_values"], self.to_frame([record]), top_k)
        return result

    def predict(self, records: list[dict]) -> list[dict]:
        proba = self.model.predict_proba(self.to_frame(records))
        scores = risk_score(proba, self.classes, self.anchors)
        categories = decide(proba, self.decision_rule, self.classes, self.anchors, self.bands)
        return [{
            "risk_score": round(float(score), 1),
            "risk_category": self.classes[int(category)],
            "probabilities": {c: round(float(v), 4) for c, v in zip(self.classes, p)},
            "model_version": self.version,
        } for p, score, category in zip(proba, scores, categories)]
