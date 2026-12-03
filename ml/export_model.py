"""
Export the trained model for the Node.js backend (serverless deployment).

    python export_model.py

Writes backend/src/ml/riskModel.json and backend/tests/fixtures/riskModelParity.json.
Then run `npm test` in backend/ to confirm the TypeScript implementation matches Python.
(train.py runs this automatically after training.)
"""
from __future__ import annotations

import sys

from src.config import load_config
from src.export import ExportError, export_model


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        export_model(load_config())
    except ExportError as err:
        print(f"Export skipped: {err}")
        sys.exit(1)


if __name__ == "__main__":
    main()
