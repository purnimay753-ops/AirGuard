"""Candidate classifiers and their (deliberately small) hyper-parameter grids."""
from __future__ import annotations

from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression


def candidate_models(random_state: int, quick: bool = False) -> dict[str, tuple[object, dict]]:
    """
    name -> (estimator, param grid). Every model handles class imbalance via
    class weights: errors on rare classes (very_high) cost more during training.
    """
    models = {
        "logistic_regression": (
            LogisticRegression(max_iter=3000, class_weight="balanced"),
            {"clf__C": [0.1, 1.0, 10.0, 100.0]},   # C = inverse regularisation strength
        ),
        "random_forest": (
            # Depth/leaf limits reduce overfitting and keep the saved model small enough to serve.
            RandomForestClassifier(n_estimators=200, class_weight="balanced_subsample",
                                   random_state=random_state, n_jobs=1),
            {"clf__max_depth": [12, 18], "clf__min_samples_leaf": [5, 10]},
        ),
        # Histogram-based gradient boosting: scikit-learn's fast implementation of
        # gradient-boosted trees (same algorithm family as XGBoost/LightGBM).
        "gradient_boosting": (
            HistGradientBoostingClassifier(class_weight="balanced", max_iter=300, early_stopping=True,
                                           random_state=random_state),
            {"clf__learning_rate": [0.05, 0.1], "clf__max_leaf_nodes": [15, 31]},
        ),
    }
    if quick:  # used by tests: one setting per model
        models = {name: (est, {k: v[:1] for k, v in grid.items()}) for name, (est, grid) in models.items()}
    return models


DISPLAY_NAMES = {
    "logistic_regression": "Logistic Regression",
    "random_forest": "Random Forest",
    "gradient_boosting": "Gradient Boosting (HistGradientBoosting)",
}
