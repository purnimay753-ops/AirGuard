"""Custom scikit-learn transformers used inside the saved pipeline."""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, OneToOneFeatureMixin, TransformerMixin

# Derived features and the reason for each (also listed in docs/ml.md).
ENGINEERED_FEATURES = {
    "pm25_exposure": "Time-weighted dose proxy: PM2.5 × share of the day spent outdoors.",
    "respiratory_history_count": "Number of pre-existing respiratory conditions (0–4).",
    "symptom_score": "Combined current-symptom burden (0–7).",
    "pm_fine_ratio": "PM2.5/PM10: high values suggest combustion sources, low values dust.",
    "stagnation_index": "1/(wind+0.5): low wind lets pollutants accumulate.",
    "smoker_x_pm25": "Interaction: PM2.5 level for current smokers, 0 otherwise.",
    "aqi_band": "CPCB AQI category as an ordinal number (0 = Good … 5 = Severe).",
}

HISTORY_COLUMNS = ["has_asthma", "has_copd", "has_allergies", "prior_respiratory_issues"]
SYMPTOM_COLUMNS = ["cough_frequency", "shortness_of_breath", "wheezing", "chest_discomfort", "recent_symptoms"]


class FeatureEngineer(BaseEstimator, TransformerMixin):
    """Adds derived features. Stateless, so identical at training and inference time."""

    def __init__(self, binary_columns: list[str] | None = None, category_columns: list[str] | None = None):
        self.binary_columns = binary_columns
        self.category_columns = category_columns

    def fit(self, X: pd.DataFrame, y=None):
        self.feature_names_in_ = np.asarray(X.columns, dtype=object)
        return self

    def transform(self, X: pd.DataFrame) -> pd.DataFrame:
        df = X.copy()
        for column in self.binary_columns or []:
            df[column] = pd.to_numeric(df[column], errors="coerce").astype(float)
        for column in self.category_columns or []:
            # Plain object dtype with np.nan for missing values. pandas 3's string dtype uses a
            # missing marker that SimpleImputer does not recognise, so without this conversion
            # missing categories would silently skip imputation.
            df[column] = df[column].astype(object).where(df[column].notna(), np.nan)

        pm25 = df["pm25"].astype(float)
        pm10 = df["pm10"].astype(float)
        df["pm25_exposure"] = pm25 * df["outdoor_hours_per_day"].astype(float) / 24.0
        df["respiratory_history_count"] = df[HISTORY_COLUMNS].astype(float).sum(axis=1, min_count=1)
        df["symptom_score"] = df[SYMPTOM_COLUMNS].astype(float).sum(axis=1, min_count=1)
        df["pm_fine_ratio"] = (pm25 / pm10.where(pm10 > 0)).clip(0, 1.5)
        df["stagnation_index"] = 1.0 / (df["wind_speed_ms"].astype(float).clip(lower=0) + 0.5)
        df["smoker_x_pm25"] = np.where(df["smoking_status"] == "current", pm25, 0.0)
        aqi = df["aqi"].astype(float)
        df["aqi_band"] = np.where(aqi.isna(), np.nan, np.digitize(aqi.fillna(0), [50, 100, 200, 300, 400], right=True))
        return df

    def get_feature_names_out(self, input_features=None):
        base = list(input_features) if input_features is not None else list(self.feature_names_in_)
        return np.asarray(base + list(ENGINEERED_FEATURES), dtype=object)


class Winsorizer(OneToOneFeatureMixin, BaseEstimator, TransformerMixin):
    """
    Outlier handling: clips each numeric column to percentiles learned on the
    TRAINING data only (default 0.5th–99.5th). Missing values are left as NaN.
    """

    def __init__(self, lower: float = 0.005, upper: float = 0.995):
        self.lower = lower
        self.upper = upper

    def fit(self, X, y=None):
        values = np.asarray(X, dtype=float)
        self.lower_bounds_ = np.nanquantile(values, self.lower, axis=0)
        self.upper_bounds_ = np.nanquantile(values, self.upper, axis=0)
        self.n_features_in_ = values.shape[1]
        return self

    def transform(self, X):
        return np.clip(np.asarray(X, dtype=float), self.lower_bounds_, self.upper_bounds_)
