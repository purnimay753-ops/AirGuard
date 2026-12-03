"""
Run the trained model on one input from the command line.

    python predict.py                       # built-in example
    python predict.py --input person.json   # your own JSON object (same keys as the example)
"""
from __future__ import annotations

import argparse
import sys
import json

from src.inference import RiskModel

EXAMPLE = {
    "age": 58, "gender": "male", "smoking_status": "current", "activity_level": "light",
    "occupation_exposure": "outdoor", "outdoor_hours_per_day": 7,
    "has_asthma": False, "has_copd": True, "has_allergies": False, "prior_respiratory_issues": True,
    "cough_frequency": 2, "shortness_of_breath": True, "wheezing": False, "chest_discomfort": False,
    "recent_symptoms": True,
    "aqi": 310, "pm25": 165, "pm10": 290, "no2": 70, "so2": 15, "co": 2.4, "o3": 35,
    "temperature_c": 14, "humidity_pct": 70, "wind_speed_ms": 1.2,
}


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")  # Windows consoles default to cp1252
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--input", help="Path to a JSON file with one input object")
    args = parser.parse_args()

    record = EXAMPLE
    if args.input:
        with open(args.input, encoding="utf-8") as fh:
            record = json.load(fh)

    result = RiskModel().predict([record])[0]
    print(json.dumps(result, indent=2))
    print("\nNote: model-estimated risk for educational purposes. Not a medical diagnosis.")


if __name__ == "__main__":
    main()
