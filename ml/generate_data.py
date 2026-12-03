"""
Generate the SYNTHETIC development dataset.

    python generate_data.py                  # 20,000 rows, seed 42
    python generate_data.py --rows 50000 --seed 7

The data is synthetic. See data/DATA_CARD.md before using it.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from src.config import DATA_DIR
from src.synthetic import generate_dataset


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")  # Windows consoles default to cp1252
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--rows", type=int, default=20_000)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out", default=str(DATA_DIR / "synthetic_respiratory_risk.csv"))
    args = parser.parse_args()

    df = generate_dataset(args.rows, args.seed)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(out, index=False)

    print(f"Wrote {len(df)} SYNTHETIC rows × {df.shape[1]} columns to {out}")
    print("Class distribution:")
    for name, share in df["risk_category"].value_counts(normalize=True).reindex(
            ["low", "moderate", "high", "very_high"]).items():
        print(f"  {name:<10} {share:6.1%}")
    missing = df.isna().mean()
    print("Missing values:", ", ".join(f"{c} {v:.1%}" for c, v in missing[missing > 0].items()))


if __name__ == "__main__":
    main()
