"""Builds the preprocessing + model pipeline from the configuration."""
from __future__ import annotations

from sklearn.compose import ColumnTransformer
from sklearn.feature_selection import VarianceThreshold
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, OrdinalEncoder, StandardScaler

from .config import Config
from .features import ENGINEERED_FEATURES, FeatureEngineer, Winsorizer


def build_preprocessor(cfg: Config) -> ColumnTransformer:
    numeric_columns = cfg.numeric + list(ENGINEERED_FEATURES)

    numeric = Pipeline([
        ("outliers", Winsorizer()),                        # clip extreme values (sensor glitches)
        ("impute", SimpleImputer(strategy="median")),      # median is robust to skew
        ("scale", StandardScaler()),                       # needed for Logistic Regression
    ])
    binary = SimpleImputer(strategy="most_frequent")
    ordinal = Pipeline([
        ("impute", SimpleImputer(strategy="most_frequent")),
        ("encode", OrdinalEncoder(categories=[cfg.ordinal[c] for c in cfg.ordinal],
                                  handle_unknown="use_encoded_value", unknown_value=-1)),
        ("scale", StandardScaler()),
    ])
    nominal = Pipeline([
        ("impute", SimpleImputer(strategy="most_frequent")),
        ("encode", OneHotEncoder(categories=[cfg.nominal[c] for c in cfg.nominal],
                                 handle_unknown="ignore", sparse_output=False)),
    ])

    return ColumnTransformer(
        [
            ("num", numeric, numeric_columns),
            ("bin", binary, cfg.binary),
            ("ord", ordinal, list(cfg.ordinal)),
            ("nom", nominal, list(cfg.nominal)),
        ],
        remainder="drop",
        verbose_feature_names_out=False,
    )


def build_pipeline(cfg: Config, classifier) -> Pipeline:
    return Pipeline([
        ("features", FeatureEngineer(binary_columns=cfg.binary, category_columns=[*cfg.ordinal, *cfg.nominal])),
        ("preprocess", build_preprocessor(cfg)),
        ("select", VarianceThreshold(threshold=0.0)),      # drops constant columns (e.g. unseen categories)
        ("clf", classifier),
    ])
