"""
Indian National AQI (CPCB) — Python port of backend/src/services/aqi/aqiCalculator.ts.
Kept identical (same continuous breakpoints) so the synthetic data and the live
application compute AQI the same way. tests/test_pipeline.py checks parity.
"""
from __future__ import annotations

import math

AQI_BAND_LIMITS = [0, 50, 100, 200, 300, 400, 500]

BREAKPOINTS: dict[str, list[float]] = {
    "pm25": [0, 30, 60, 90, 120, 250, 380],
    "pm10": [0, 50, 100, 250, 350, 430, 600],
    "no2": [0, 40, 80, 180, 280, 400, 800],
    "so2": [0, 40, 80, 380, 800, 1600, 2400],
    "co": [0, 1, 2, 10, 17, 34, 50],          # mg/m³
    "o3": [0, 50, 100, 168, 208, 748, 1000],
}


def sub_index(pollutant: str, concentration: float | None) -> int | None:
    if concentration is None or not math.isfinite(concentration) or concentration < 0:
        return None
    bp = BREAKPOINTS[pollutant]
    if concentration >= bp[-1]:
        return 500
    for i in range(len(bp) - 1):
        if concentration <= bp[i + 1]:
            c_low, c_high = bp[i], bp[i + 1]
            i_low, i_high = AQI_BAND_LIMITS[i], AQI_BAND_LIMITS[i + 1]
            # floor(x + 0.5) matches JavaScript Math.round
            return math.floor(i_low + (concentration - c_low) * (i_high - i_low) / (c_high - c_low) + 0.5)
    return 500


def compute_aqi(values: dict[str, float | None]) -> int | None:
    """AQI = max sub-index; needs >= 3 pollutants including PM2.5 or PM10 (CPCB rule)."""
    indices = {p: sub_index(p, values.get(p)) for p in BREAKPOINTS}
    available = {p: v for p, v in indices.items() if v is not None}
    if len(available) < 3 or (indices["pm25"] is None and indices["pm10"] is None):
        return None
    return max(available.values())


def category_for_aqi(aqi: float) -> str:
    if aqi <= 50:
        return "good"
    if aqi <= 100:
        return "satisfactory"
    if aqi <= 200:
        return "moderate"
    if aqi <= 300:
        return "poor"
    if aqi <= 400:
        return "very_poor"
    return "severe"
