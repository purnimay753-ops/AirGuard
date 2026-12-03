"""API tests against the trained model in models/ (run `python train.py` first)."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from src import api

HIGH_RISK = {
    "age": 58, "gender": "male", "smoking_status": "current", "activity_level": "light",
    "occupation_exposure": "outdoor", "outdoor_hours_per_day": 7,
    "has_asthma": False, "has_copd": True, "has_allergies": False, "prior_respiratory_issues": True,
    "cough_frequency": 2, "shortness_of_breath": True, "wheezing": False, "chest_discomfort": False,
    "recent_symptoms": True,
    "aqi": 310, "pm25": 165, "pm10": 290, "no2": 70, "so2": 15, "co": 2.4, "o3": 35,
    "temperature_c": 14, "humidity_pct": 70, "wind_speed_ms": 1.2,
}
LOW_RISK = {**HIGH_RISK, "age": 25, "smoking_status": "never", "occupation_exposure": "indoor",
            "outdoor_hours_per_day": 1, "has_copd": False, "prior_respiratory_issues": False,
            "cough_frequency": 0, "shortness_of_breath": False, "recent_symptoms": False,
            "aqi": 45, "pm25": 18, "pm10": 35, "no2": 20, "co": 0.5}
TOKEN = "test-token-1234567890"


@pytest.fixture(scope="module")
def client():
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("ML_SERVICE_TOKEN", TOKEN)
        with TestClient(api.app) as c:
            c.headers["X-Internal-Token"] = TOKEN
            yield c


def test_health_reports_loaded_model(client):
    body = client.get("/health").json()
    assert body["model_loaded"] is True and body["model_version"].startswith("rsk-")


def test_prediction_is_ordered_and_explained(client):
    high = client.post("/predict", json=HIGH_RISK).json()
    low = client.post("/predict", json=LOW_RISK).json()
    assert high["risk_score"] > low["risk_score"]
    assert high["risk_category"] in ("high", "very_high")
    assert low["risk_category"] in ("low", "moderate")
    factors = high["explanation"]["top_factors"]
    assert factors and all(f["direction"] == "increased" for f in factors[:3])
    assert "not a medical diagnosis" in high["disclaimer"]
    assert sum(high["probabilities"].values()) == pytest.approx(1, abs=1e-3)


def test_missing_environment_values_are_allowed(client):
    partial = {k: v for k, v in HIGH_RISK.items() if k not in ("so2", "o3", "humidity_pct")}
    assert client.post("/predict", json=partial).status_code == 200


def test_invalid_input_is_rejected(client):
    assert client.post("/predict", json={**HIGH_RISK, "age": 5}).status_code == 422
    assert client.post("/predict", json={**HIGH_RISK, "smoking_status": "sometimes"}).status_code == 422
    assert client.post("/predict", json={**HIGH_RISK, "unexpected": 1}).status_code == 422


def test_token_is_required(client):
    response = client.post("/predict", json=HIGH_RISK, headers={"X-Internal-Token": "wrong"})
    assert response.status_code == 401


def test_model_info_exposes_comparison(client):
    info = client.get("/model-info").json()
    assert len(info["comparison"]) == 3
    assert sum(c["selected"] for c in info["comparison"]) == 1
    assert info["dataset"]["synthetic"] is True
