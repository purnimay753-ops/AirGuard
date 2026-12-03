"""
SYNTHETIC dataset generator for AirGuard.

Why synthetic?  No public dataset links an individual's respiratory outcome to
their personal air-pollution exposure, lifestyle and symptoms. Hospital and
cohort datasets are access-restricted. So we generate data from an explicit,
documented process. The ML pipeline is real; what the model learns is THIS
process, not clinical truth. See data/DATA_CARD.md.

Generative story
----------------
1. Sample a person (age, gender, smoking, activity, occupation, outdoor hours,
   respiratory history).
2. Sample the environment they were exposed to (pollutants as 24 h / 8 h
   averages, weather) and compute CPCB AQI from it.
3. Sample current symptoms from a "symptom propensity" that depends on
   vulnerability and exposure.
4. Compute a hidden (latent) risk value = weighted sum of factors +
   interactions + random noise. Weights are ASSUMPTIONS chosen so that the
   direction of each effect is plausible; magnitudes are not taken from studies.
5. Cut the latent value into 4 classes at fixed quantiles (imbalanced on
   purpose: 45 / 30 / 17 / 8 %), then flip 4 % of labels to an adjacent class
   (annotation noise).
6. Make the data realistically messy: missing values and sensor glitches.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from .aqi import compute_aqi

CLASSES = ["low", "moderate", "high", "very_high"]
CLASS_SHARES = (0.45, 0.30, 0.17, 0.08)
LABEL_NOISE_RATE = 0.04
LATENT_NOISE_SD = 0.6

# Fraction of values set to missing per column (simulates incomplete records/sensors)
MISSING_RATES = {
    "temperature_c": 0.03, "humidity_pct": 0.03, "wind_speed_ms": 0.03,
    "no2": 0.03, "so2": 0.04, "o3": 0.03, "co": 0.03, "pm10": 0.02,
    "activity_level": 0.02, "occupation_exposure": 0.015,
}
SENSOR_GLITCH_RATE = 0.004   # PM2.5 readings multiplied 3–6× AFTER labelling (bad sensor values)

# Latent-risk weights (ASSUMPTIONS — documented in DATA_CARD.md). Gender has weight 0 on purpose.
W = {
    "age_per_year": 0.020, "age_over_60_sq": 0.0006,
    "smoking_former": 0.35, "smoking_current": 0.90,
    "asthma": 0.90, "copd": 1.30, "allergies": 0.30, "prior_issues": 0.45,
    "log_pm25": 0.55, "log_pm10": 0.15, "no2": 0.004, "o3": 0.003,
    "dose": 0.25,
    "smoker_x_high_pm25": 0.35, "asthma_x_high_pollution": 0.45,
    "active_x_high_pm25": 0.20, "sedentary": 0.10,
    "industrial": 0.35, "outdoor_job": 0.15,
    "very_humid": 0.15, "very_dry": 0.10, "cold": 0.10, "very_hot": 0.15,
    "cough_per_level": 0.35, "breathlessness": 0.50, "wheezing": 0.45,
    "chest_discomfort": 0.30, "recent_symptoms": 0.30,
}


def _sigmoid(x: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-x))


def generate_dataset(n_rows: int = 20_000, seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = n_rows

    # ---- 1. Person ----
    age = np.clip(rng.normal(38, 16, n), 12, 90).round()
    gender = rng.choice(["male", "female", "other"], n, p=[0.51, 0.48, 0.01])
    smoking = np.where(
        gender == "male",
        rng.choice(["never", "former", "current"], n, p=[0.62, 0.12, 0.26]),
        rng.choice(["never", "former", "current"], n, p=[0.92, 0.04, 0.04]),
    )
    smoking = np.where(age < 16, "never", smoking)
    is_former, is_current = smoking == "former", smoking == "current"

    activity = rng.choice(["sedentary", "light", "moderate", "active"], n, p=[0.25, 0.35, 0.28, 0.12])
    occupation = rng.choice(["indoor", "mixed", "outdoor", "industrial"], n, p=[0.45, 0.30, 0.17, 0.08])
    mean_outdoor = pd.Series(occupation).map({"indoor": 1.5, "mixed": 3.0, "outdoor": 6.5, "industrial": 4.5}).to_numpy()
    outdoor_hours = np.clip(rng.gamma(4.0, mean_outdoor / 4.0), 0, 16).round(1)

    asthma = rng.random(n) < np.where(age < 18, 0.10, 0.07)
    copd = rng.random(n) < _sigmoid(-5.2 + 0.06 * (age - 40) + 1.3 * is_current + 0.7 * is_former)
    allergies = rng.random(n) < 0.18
    prior = rng.random(n) < (0.10 + 0.12 * asthma + 0.15 * copd)

    # ---- 2. Environment (24 h / 8 h averages) ----
    pm25 = np.clip(np.exp(rng.normal(np.log(55), 0.75, n)), 5, 450)
    pm10 = pm25 * rng.uniform(1.3, 2.3, n)
    no2 = np.clip(12 + 0.3 * pm25 * rng.uniform(0.5, 1.5, n) + rng.normal(0, 6, n), 3, 300)
    so2 = np.clip(np.exp(rng.normal(np.log(12), 0.5, n)), 2, 200)
    co = np.clip((0.3 + 0.012 * pm25) * np.exp(rng.normal(0, 0.2, n)), 0.1, 15)
    o3 = np.clip(np.exp(rng.normal(np.log(42), 0.5, n)), 2, 300)
    temperature = np.clip(rng.normal(27, 7, n), 2, 47)
    humidity = np.clip(rng.normal(60, 18, n), 8, 100)
    wind = np.clip(rng.gamma(2.5, 1.1, n), 0.1, 15)
    aqi = np.array([
        compute_aqi({"pm25": a, "pm10": b, "no2": c, "so2": d, "co": e, "o3": f})
        for a, b, c, d, e, f in zip(pm25, pm10, no2, so2, co, o3)
    ], dtype=float)

    # ---- 3. Symptoms ----
    smoke_level = is_former * 1 + is_current * 2
    vulnerability = 0.8 * asthma + 1.1 * copd + 0.4 * allergies + 0.5 * prior + 0.45 * smoke_level + 0.012 * (age - 40)
    exposure = 0.45 * np.log(pm25 / 40) + 0.12 * np.log1p(outdoor_hours)
    propensity = -1.6 + vulnerability + exposure + rng.normal(0, 0.8, n)
    cough = np.digitize(propensity + rng.normal(0, 0.5, n), [-0.3, 0.9, 1.9])   # 0..3
    breathless = rng.random(n) < _sigmoid(propensity - 1.0)
    wheeze = rng.random(n) < _sigmoid(propensity - 1.4 + 0.8 * asthma)
    chest = rng.random(n) < _sigmoid(propensity - 1.8)
    recent = rng.random(n) < _sigmoid(propensity - 0.6)

    # ---- 4. Latent risk ----
    high_pm = pm25 > 90
    latent = (
        W["age_per_year"] * (age - 40)
        + W["age_over_60_sq"] * np.maximum(age - 60, 0) ** 2
        + W["smoking_former"] * is_former + W["smoking_current"] * is_current
        + W["asthma"] * asthma + W["copd"] * copd + W["allergies"] * allergies + W["prior_issues"] * prior
        + W["log_pm25"] * np.log(pm25 / 30) + W["log_pm10"] * np.log(pm10 / 50)
        + W["no2"] * (no2 - 40) + W["o3"] * (o3 - 50)
        + W["dose"] * np.log1p(pm25 * outdoor_hours / 100)
        + W["smoker_x_high_pm25"] * (is_current & high_pm)
        + W["asthma_x_high_pollution"] * (asthma & ((pm25 > 60) | (o3 > 100)))
        + W["active_x_high_pm25"] * ((activity == "active") & high_pm)
        + W["sedentary"] * (activity == "sedentary")
        + W["industrial"] * (occupation == "industrial") + W["outdoor_job"] * (occupation == "outdoor")
        + W["very_humid"] * (humidity > 85) + W["very_dry"] * (humidity < 25)
        + W["cold"] * (temperature < 10) + W["very_hot"] * (temperature > 40)
        + W["cough_per_level"] * cough + W["breathlessness"] * breathless + W["wheezing"] * wheeze
        + W["chest_discomfort"] * chest + W["recent_symptoms"] * recent
        + rng.normal(0, LATENT_NOISE_SD, n)
    )

    # ---- 5. Labels ----
    thresholds = np.quantile(latent, np.cumsum(CLASS_SHARES)[:-1])
    label = np.digitize(latent, thresholds)
    flip = rng.random(n) < LABEL_NOISE_RATE
    label = np.where(flip, np.clip(label + rng.choice([-1, 1], n), 0, 3), label)

    df = pd.DataFrame({
        "age": age,
        "gender": gender,
        "smoking_status": smoking,
        "activity_level": activity,
        "occupation_exposure": occupation,
        "outdoor_hours_per_day": outdoor_hours,
        "has_asthma": asthma.astype(int),
        "has_copd": copd.astype(int),
        "has_allergies": allergies.astype(int),
        "prior_respiratory_issues": prior.astype(int),
        "cough_frequency": cough,
        "shortness_of_breath": breathless.astype(int),
        "wheezing": wheeze.astype(int),
        "chest_discomfort": chest.astype(int),
        "recent_symptoms": recent.astype(int),
        "aqi": aqi,
        "pm25": pm25.round(1),
        "pm10": pm10.round(1),
        "no2": no2.round(1),
        "so2": so2.round(1),
        "co": co.round(3),
        "o3": o3.round(1),
        "temperature_c": temperature.round(1),
        "humidity_pct": humidity.round(0),
        "wind_speed_ms": wind.round(1),
        "risk_category": np.array(CLASSES)[label],
    })

    # ---- 6. Messy data ----
    for column, rate in MISSING_RATES.items():
        df.loc[rng.random(n) < rate, column] = np.nan
    glitch = rng.random(n) < SENSOR_GLITCH_RATE
    df.loc[glitch, "pm25"] = (df.loc[glitch, "pm25"] * rng.uniform(3, 6, glitch.sum())).clip(upper=999).round(1)

    return df
