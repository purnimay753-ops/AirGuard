"""Paths and configuration loading."""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

import yaml

ML_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ML_ROOT / "data"
MODELS_DIR = ML_ROOT / "models"
DEFAULT_CONFIG_PATH = ML_ROOT / "dataset_config.yaml"

MODEL_PATH = MODELS_DIR / "model.joblib"
METADATA_PATH = MODELS_DIR / "metadata.json"
METRICS_PATH = MODELS_DIR / "metrics.json"


@dataclass(frozen=True)
class Config:
    raw: dict[str, Any]

    @property
    def dataset(self) -> dict[str, Any]:
        return self.raw["dataset"]

    @property
    def classes(self) -> list[str]:
        return list(self.raw["dataset"]["classes"])

    @property
    def target(self) -> str:
        return self.raw["dataset"]["target"]

    @property
    def numeric(self) -> list[str]:
        return list(self.raw["features"]["numeric"])

    @property
    def binary(self) -> list[str]:
        return list(self.raw["features"]["binary"])

    @property
    def ordinal(self) -> dict[str, list[str]]:
        return dict(self.raw["features"]["ordinal"])

    @property
    def nominal(self) -> dict[str, list[str]]:
        return dict(self.raw["features"]["nominal"])

    @property
    def raw_feature_columns(self) -> list[str]:
        """Every input column the model expects (before feature engineering)."""
        return self.numeric + self.binary + list(self.ordinal) + list(self.nominal)

    @property
    def training(self) -> dict[str, Any]:
        return self.raw["training"]

    @property
    def anchors(self) -> dict[str, float]:
        return dict(self.raw["risk_score"]["anchors"])

    @property
    def bands(self) -> dict[str, list[int]]:
        return dict(self.raw["risk_score"]["bands"])


def load_config(path: Path | str = DEFAULT_CONFIG_PATH) -> Config:
    with open(path, encoding="utf-8") as fh:
        return Config(yaml.safe_load(fh))
