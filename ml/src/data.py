"""Dataset loading and validation (works for the synthetic set or a real replacement)."""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

from .config import ML_ROOT, Config


@dataclass
class LoadedDataset:
    X: pd.DataFrame
    y: np.ndarray            # integer class index (0 = lowest risk)
    report: dict             # cleaning summary for metrics.json / the report


def load_dataset(cfg: Config, path: Path | str | None = None) -> LoadedDataset:
    csv_path = Path(path) if path else ML_ROOT / cfg.dataset["path"]
    if not csv_path.exists():
        raise FileNotFoundError(f"Dataset not found at {csv_path}. Run `python generate_data.py` first.")
    df = pd.read_csv(csv_path)
    # Store a path relative to ml/ so reports do not contain local folder or user names.
    try:
        source = csv_path.resolve().relative_to(ML_ROOT).as_posix()
    except ValueError:
        source = csv_path.name
    return prepare_dataframe(cfg, df, source=source)


def prepare_dataframe(cfg: Config, df: pd.DataFrame, source: str = "dataframe") -> LoadedDataset:
    rows_in = len(df)
    df = df.rename(columns=cfg.dataset.get("column_mapping") or {})

    required = cfg.raw_feature_columns + [cfg.target]
    missing_columns = [c for c in required if c not in df.columns]
    if missing_columns:
        raise ValueError(f"Dataset is missing required columns: {missing_columns}. "
                         "Use column_mapping in dataset_config.yaml to rename them.")

    # Normalise the target to the configured class names; drop unusable rows.
    target = df[cfg.target].astype(str).str.strip()
    target_mapping = {str(k): v for k, v in (cfg.dataset.get("target_mapping") or {}).items()}
    if target_mapping:
        target = target.map(lambda v: target_mapping.get(v, v))
    valid_target = target.isin(cfg.classes)

    df = df.loc[valid_target, required].copy()
    df[cfg.target] = target[valid_target]
    rows_bad_target = int((~valid_target).sum())

    duplicates = df.duplicated()
    df = df.loc[~duplicates]

    class_index = {name: i for i, name in enumerate(cfg.classes)}
    y = df[cfg.target].map(class_index).to_numpy()
    X = df[cfg.raw_feature_columns].reset_index(drop=True)

    report = {
        "source": source,
        "rows_in": rows_in,
        "rows_dropped_invalid_target": rows_bad_target,
        "rows_dropped_duplicates": int(duplicates.sum()),
        "rows_used": int(len(X)),
        "missing_values_per_column": {c: int(n) for c, n in X.isna().sum().items() if n > 0},
        "class_counts": {c: int((y == i).sum()) for c, i in class_index.items()},
    }
    return LoadedDataset(X=X, y=y, report=report)
