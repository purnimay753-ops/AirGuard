"""
AirGuard ML inference service (FastAPI).

Run from the ml/ directory:
    python -m uvicorn src.api:app --port 8000

Endpoints
    GET  /health       liveness + loaded model version
    GET  /model-info   model card data (metrics, comparison, importance) for the Analytics page
    POST /predict      risk score, category, probabilities and explanation

Only the AirGuard backend should call this service. When ML_SERVICE_TOKEN is
set, every request except /health must send it in the X-Internal-Token header.
"""
from __future__ import annotations

import json
import logging
import os
import secrets
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from .config import METRICS_PATH, ML_ROOT
from .inference import RiskModel
from .model_card import build_model_card

logger = logging.getLogger("airguard.ml")
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

DISCLAIMER = ("This is a model-estimated respiratory health risk for educational/informational purposes. "
              "It is not a medical diagnosis and should not replace professional medical advice.")


def _load_env_file() -> None:
    """Read ML_SERVICE_TOKEN from the monorepo .env when not set in the environment (local dev)."""
    env_file = ML_ROOT.parent / ".env"
    if "ML_SERVICE_TOKEN" in os.environ or not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        if line.startswith("ML_SERVICE_TOKEN="):
            os.environ["ML_SERVICE_TOKEN"] = line.split("=", 1)[1].strip()


_load_env_file()
state: dict = {"model": None, "load_error": None}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        state["model"] = RiskModel()
        logger.info("Loaded model %s (%s)", state["model"].version, state["model"].metadata["algorithm"])
    except Exception as exc:  # keep serving /health so the backend can report the problem
        state["load_error"] = str(exc)
        logger.error("Model could not be loaded: %s", exc)
    yield


app = FastAPI(title="AirGuard ML Service", version="1.0.0", lifespan=lifespan)


def require_internal_token(x_internal_token: str | None = Header(default=None)) -> None:
    expected = os.environ.get("ML_SERVICE_TOKEN")
    if expected and not (x_internal_token and secrets.compare_digest(x_internal_token, expected)):
        raise HTTPException(status_code=401, detail="Invalid internal token")


def get_model() -> RiskModel:
    if state["model"] is None:
        raise HTTPException(status_code=503, detail="Model not loaded. Run `python train.py` and restart the service.")
    return state["model"]


@app.exception_handler(Exception)
async def unhandled_error(_request: Request, exc: Exception):
    logger.exception("Unhandled error: %s", exc)
    return JSONResponse(status_code=500, content={"detail": "Internal error in the ML service"})


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------
class PredictionInput(BaseModel):
    """Model input. Environmental values may be null (they are imputed, as in training)."""
    model_config = ConfigDict(extra="forbid")

    age: float = Field(ge=10, le=100)
    gender: Literal["male", "female", "other", "prefer_not_to_say"]
    smoking_status: Literal["never", "former", "current"]
    activity_level: Literal["sedentary", "light", "moderate", "active"]
    occupation_exposure: Literal["indoor", "mixed", "outdoor", "industrial"]
    outdoor_hours_per_day: float = Field(ge=0, le=24)
    has_asthma: bool
    has_copd: bool
    has_allergies: bool
    prior_respiratory_issues: bool
    cough_frequency: int = Field(ge=0, le=3)
    shortness_of_breath: bool
    wheezing: bool
    chest_discomfort: bool
    recent_symptoms: bool
    aqi: float | None = Field(default=None, ge=0, le=500)
    pm25: float | None = Field(default=None, ge=0, le=2000)
    pm10: float | None = Field(default=None, ge=0, le=3000)
    no2: float | None = Field(default=None, ge=0, le=2000)
    so2: float | None = Field(default=None, ge=0, le=5000)
    co: float | None = Field(default=None, ge=0, le=100)
    o3: float | None = Field(default=None, ge=0, le=2000)
    temperature_c: float | None = Field(default=None, ge=-30, le=60)
    humidity_pct: float | None = Field(default=None, ge=0, le=100)
    wind_speed_ms: float | None = Field(default=None, ge=0, le=80)


class Factor(BaseModel):
    key: str
    label: str
    log_odds_effect: float      # change in log-odds of elevated risk caused by this group
    share_percent: int          # share of the total explained effect
    score_change: float         # change in the 0–100 score (small when the model is saturated)
    direction: Literal["increased", "decreased"]
    value: str
    reference_value: str
    statement: str


class Explanation(BaseModel):
    method: str
    reference_score: float
    reference_description: str
    top_factors: list[Factor]
    note: str


class PredictionOutput(BaseModel):
    risk_score: float
    risk_category: Literal["low", "moderate", "high", "very_high"]
    probabilities: dict[str, float]
    model_version: str
    explanation: Explanation
    disclaimer: str


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
@app.get("/health")
def health():
    model = state["model"]
    return {
        "status": "ok" if model else "degraded",
        "model_loaded": model is not None,
        "model_version": model.version if model else None,
        "error": state["load_error"],
    }


@app.post("/predict", response_model=PredictionOutput, dependencies=[Depends(require_internal_token)])
def predict(payload: PredictionInput, model: RiskModel = Depends(get_model)):
    result = model.predict_with_explanation(payload.model_dump())
    return {**result, "disclaimer": DISCLAIMER}


@app.get("/model-info", dependencies=[Depends(require_internal_token)])
def model_info(model: RiskModel = Depends(get_model)):
    metrics = json.loads(Path(METRICS_PATH).read_text(encoding="utf-8"))
    return build_model_card(model.metadata, metrics, serving="Python FastAPI inference service (scikit-learn pipeline)")
