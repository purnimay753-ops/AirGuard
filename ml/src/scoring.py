"""Turns class probabilities into the 0–100 risk score and the risk category."""
from __future__ import annotations

import numpy as np


def risk_score(probabilities: np.ndarray, classes: list[str], anchors: dict[str, float]) -> np.ndarray:
    """
    Probability-weighted average of band midpoints.
    Example: P = (low .1, moderate .6, high .3, very_high 0)
             score = .1×15 + .6×45.5 + .3×70.5 = 50.0
    A confident prediction lands in the middle of its band; an uncertain one
    lands between bands, which honestly reflects the model's uncertainty.
    """
    weights = np.array([anchors[c] for c in classes], dtype=float)
    return np.asarray(probabilities, dtype=float) @ weights


def band_index(scores: np.ndarray, classes: list[str], bands: dict[str, list[int]]) -> np.ndarray:
    """Index of the band each score falls in (bands are inclusive integer ranges, e.g. 31–60)."""
    upper_limits = [bands[c][1] for c in classes[:-1]]
    return np.digitize(np.asarray(scores, dtype=float), upper_limits, right=True)


def decide(probabilities: np.ndarray, rule: str, classes: list[str],
           anchors: dict[str, float], bands: dict[str, list[int]]) -> np.ndarray:
    """Class index per row according to the decision rule ('argmax' or 'score_band')."""
    probabilities = np.asarray(probabilities, dtype=float)
    if rule == "argmax":
        return probabilities.argmax(axis=1)
    if rule == "score_band":
        return band_index(risk_score(probabilities, classes, anchors), classes, bands)
    raise ValueError(f"Unknown decision rule: {rule}")
