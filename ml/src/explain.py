"""
Per-prediction explanations by GROUP OCCLUSION.

For each group of related inputs (e.g. "Smoking status", "PM2.5 level") we ask:
    "How would the risk score change if this person had the REFERENCE value
     for this group, with everything else unchanged?"
The reference is a typical person in typical air (training-set medians/modes,
no conditions, no symptoms), stored in metadata.json.

    contribution = f(actual inputs) − f(inputs with this group reset)

where f is the LOG-ODDS of elevated risk: log(P(high or very_high) / P(low or moderate)).
Log-odds is used instead of the 0–100 score because the score saturates: when the
model is ~100 % sure, removing one factor barely moves the score even though the
factor matters. Log-odds keeps changing near 0 % and 100 %. Each factor's share of
the total explained effect is reported, plus the score-point change when visible.

Positive → this factor pushed the estimate up; negative → pulled it down.

Properties (stated in the UI and report):
  - Model-agnostic: works for whichever model train.py selects.
  - Explains the MODEL's behaviour, not biology: "contributed to the model's
    estimate", never "caused".
  - One-at-a-time: contributions need not add up exactly to the total, because
    the model can combine factors (interactions, the nonlinear score mapping).
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from .scoring import risk_score

# key, user-facing label, raw input columns, unit for display
FACTOR_GROUPS: list[tuple[str, str, list[str], str]] = [
    ("pm25", "PM2.5 level", ["pm25"], "µg/m³"),
    ("aqi", "Overall air quality (AQI)", ["aqi"], ""),
    ("pm10", "PM10 level", ["pm10"], "µg/m³"),
    ("other_pollutants", "Other pollutants (NO₂, O₃, CO, SO₂)", ["no2", "o3", "co", "so2"], ""),
    ("weather", "Weather (temperature, humidity, wind)", ["temperature_c", "humidity_pct", "wind_speed_ms"], ""),
    ("outdoor_time", "Time spent outdoors", ["outdoor_hours_per_day"], "h/day"),
    ("occupation", "Occupational exposure", ["occupation_exposure"], ""),
    ("activity", "Physical activity level", ["activity_level"], ""),
    ("age", "Age", ["age"], "years"),
    ("gender", "Gender", ["gender"], ""),
    ("smoking", "Smoking status", ["smoking_status"], ""),
    ("asthma", "Asthma history", ["has_asthma"], ""),
    ("copd", "COPD history", ["has_copd"], ""),
    ("allergies", "Allergies", ["has_allergies"], ""),
    ("prior_issues", "Previous respiratory problems", ["prior_respiratory_issues"], ""),
    ("cough", "Cough frequency", ["cough_frequency"], ""),
    ("breathlessness", "Shortness of breath", ["shortness_of_breath"], ""),
    ("wheezing", "Wheezing", ["wheezing"], ""),
    ("chest_discomfort", "Chest discomfort", ["chest_discomfort"], ""),
    ("recent_symptoms", "Recent respiratory symptoms", ["recent_symptoms"], ""),
]

COUGH_LABELS = {0: "none", 1: "occasional", 2: "frequent", 3: "persistent"}
METHOD = "group occlusion against a reference profile (log-odds of elevated risk)"
REFERENCE_DESCRIPTION = ("a typical person from the training data (median age, non-smoker, "
                         "no respiratory conditions or symptoms) in median air quality")
NOTE = ("These factors contributed to the model's risk estimate. They describe how the model behaves, "
        "not medical causes. Contributions are computed one at a time and need not add up exactly.")
MIN_LOG_ODDS = 0.05      # smaller effects are not shown
EPS = 1e-300   # only guards against log(0)


def _format(column: str, value, unit: str) -> str:
    if value is None or (isinstance(value, float) and np.isnan(value)):
        return "not provided"
    if column == "cough_frequency":
        return COUGH_LABELS.get(int(value), str(value))
    if column.startswith("has_") or column in ("prior_respiratory_issues", "shortness_of_breath", "wheezing",
                                                "chest_discomfort", "recent_symptoms"):
        return "yes" if float(value) >= 0.5 else "no"
    if isinstance(value, str):
        return value.replace("_", " ")
    number = float(value)
    text = f"{number:.0f}" if abs(number) >= 10 or number == int(number) else f"{number:.1f}"
    return f"{text} {unit}".strip()


def _differs(frame_row: pd.Series, reference: dict, columns: list[str]) -> bool:
    for c in columns:
        value, ref = frame_row[c], reference[c]
        if pd.isna(value):
            continue
        if isinstance(ref, str):
            if str(value) != ref:
                return True
        elif abs(float(value) - float(ref)) > 1e-9:
            return True
    return False


def explain_prediction(model, classes: list[str], anchors: dict[str, float], reference: dict,
                       frame: pd.DataFrame, top_k: int = 6) -> dict:
    """`frame` is the single-row DataFrame produced by RiskModel.to_frame()."""
    row = frame.iloc[0]
    groups = [g for g in FACTOR_GROUPS if _differs(row, reference, g[2])]

    variants = [frame]
    for _, _, columns, _ in groups:
        variant = frame.copy()
        for c in columns:
            if not pd.isna(row[c]):
                variant[c] = reference[c]
        variants.append(variant)
    reference_frame = pd.DataFrame([{c: reference[c] for c in frame.columns}]).astype(frame.dtypes.to_dict())
    variants.append(reference_frame)

    proba = model.predict_proba(pd.concat(variants, ignore_index=True))
    scores = risk_score(proba, classes, anchors)
    # Sum each side separately (not 1 − p): keeps tiny probabilities like 1e-12 exact.
    split = classes.index("high")
    elevated = np.maximum(proba[:, split:].sum(axis=1), EPS)
    not_elevated = np.maximum(proba[:, :split].sum(axis=1), EPS)
    log_odds = np.log(elevated) - np.log(not_elevated)
    actual, reference_score = float(scores[0]), float(scores[-1])

    raw = []
    for (key, label, columns, unit), lo_without, score_without in zip(groups, log_odds[1:-1], scores[1:-1]):
        effect = float(log_odds[0] - lo_without)
        if abs(effect) >= MIN_LOG_ODDS:
            raw.append((key, label, columns, unit, effect, actual - float(score_without)))
    total = sum(abs(r[4]) for r in raw) or 1.0

    factors = []
    for key, label, columns, unit, effect, score_change in raw:
        values = ", ".join(_format(c, row[c], unit) for c in columns if not pd.isna(row[c]))
        typical = ", ".join(_format(c, reference[c], unit) for c in columns if not pd.isna(row[c]))
        direction = "increased" if effect > 0 else "decreased"
        share = round(100 * abs(effect) / total)
        points = f", changing the score by {score_change:+.1f} points" if abs(score_change) >= 0.5 else ""
        factors.append({
            "key": key,
            "label": label,
            "log_odds_effect": round(effect, 3),
            "share_percent": share,
            "score_change": round(score_change, 1),
            "direction": direction,
            "value": values,
            "reference_value": typical,
            "statement": f"{label}: {values} (reference: {typical}) {direction} the model's estimate "
                         f"({share}% of the explained effect{points}).",
        })
    factors.sort(key=lambda f: abs(f["log_odds_effect"]), reverse=True)

    return {
        "method": METHOD,
        "reference_score": round(reference_score, 1),
        "reference_description": REFERENCE_DESCRIPTION,
        "top_factors": factors[:top_k],
        "note": NOTE,
    }
