"""Train and evaluate Linear Regression vs Random Forest Regression models for WaitLess."""

from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
ARTIFACTS_DIR = BASE_DIR / "artifacts"
DATASET_PATH = DATA_DIR / "wait_history.csv"
MODELS_PATH = ARTIFACTS_DIR / "models.joblib"
METRICS_PATH = ARTIFACTS_DIR / "metrics.json"

CATEGORY_DEFAULT_DURATION = {
    "clinic": 12.0,
    "barber": 22.0,
    "restaurant": 30.0,
}

FEATURE_COLUMNS = [
    "category",
    "queue_size",
    "staff_capacity",
    "service_duration_min",
    "hour_of_day",
    "day_of_week",
    "recent_queue_change",
]


def normalize_category(raw: str | None) -> str:
    value = (raw or "").strip().lower()
    if any(token in value for token in ("clinic", "medical", "doctor", "health", "hospital")):
        return "clinic"
    if any(token in value for token in ("barber", "salon", "saloon", "hair")):
        return "barber"
    return "restaurant"


def generate_synthetic_dataset(n_samples: int = 1800, seed: int = 42) -> list[dict[str, Any]]:
    """Generate realistic waiting-time records across categories, staff counts, and hours."""
    rng = np.random.default_rng(seed)
    categories = ["clinic", "barber", "restaurant"]
    rows: list[dict[str, Any]] = []

    for _ in range(n_samples):
        category = str(rng.choice(categories))
        hour_of_day = int(rng.integers(8, 23))
        day_of_week = int(rng.integers(0, 7))
        is_weekend = day_of_week >= 5

        if category == "clinic":
            staff_capacity = int(rng.integers(1, 5))
            service_duration = float(rng.normal(12.0, 2.5))
            peak_hours = hour_of_day in (9, 10, 11, 17, 18, 19)
            queue_size = int(rng.integers(0, 18 if peak_hours else 10))
        elif category == "barber":
            staff_capacity = int(rng.integers(1, 6))
            service_duration = float(rng.normal(22.0, 4.0))
            peak_hours = is_weekend or hour_of_day in (11, 12, 17, 18, 19, 20)
            queue_size = int(rng.integers(0, 14 if peak_hours else 8))
        else:
            staff_capacity = int(rng.integers(2, 12))
            service_duration = float(rng.normal(30.0, 5.5))
            peak_hours = (hour_of_day in (12, 13, 14, 19, 20, 21)) or is_weekend
            queue_size = int(rng.integers(0, 22 if peak_hours else 9))

        service_duration = float(np.clip(service_duration, 6.0, 50.0))
        recent_queue_change = int(rng.integers(-4, 7)) if queue_size > 0 else 0

        if queue_size == 0:
            wait_minutes = 0.0
        else:
            effective_load = queue_size / max(1, staff_capacity)
            peak_multiplier = 1.24 if peak_hours else 0.94
            weekend_multiplier = 1.12 if is_weekend else 1.0
            trend_minutes = max(-4.0, recent_queue_change * 1.45)
            non_linear_congestion = 1.35 * (effective_load ** 1.35)
            noise = float(rng.normal(0.0, 2.4))

            raw_wait = (
                effective_load * service_duration * peak_multiplier * weekend_multiplier
                + non_linear_congestion
                + trend_minutes
                + noise
            )
            wait_minutes = float(np.clip(round(raw_wait, 1), 1.0, 240.0))

        rows.append(
            {
                "category": category,
                "queue_size": queue_size,
                "staff_capacity": staff_capacity,
                "service_duration_min": round(service_duration, 2),
                "hour_of_day": hour_of_day,
                "day_of_week": day_of_week,
                "recent_queue_change": recent_queue_change,
                "wait_minutes": round(wait_minutes, 1),
            }
        )

    return rows


def save_dataset_csv(rows: list[dict[str, Any]], path: Path = DATASET_PATH) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [*FEATURE_COLUMNS, "wait_minutes"]
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def rows_to_arrays(rows: list[dict[str, Any]]) -> tuple[np.ndarray, np.ndarray]:
    x = np.array([[row[col] for col in FEATURE_COLUMNS] for row in rows], dtype=object)
    y = np.array([float(row["wait_minutes"]) for row in rows], dtype=float)
    return x, y


def build_preprocessor() -> ColumnTransformer:
    return ColumnTransformer(
        transformers=[
            ("category", OneHotEncoder(handle_unknown="ignore"), [0]),
            ("numeric", StandardScaler(), [1, 2, 3, 4, 5, 6]),
        ]
    )


def evaluate_model(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    mae = float(mean_absolute_error(y_true, y_pred))
    rmse = float(np.sqrt(mean_squared_error(y_true, y_pred)))
    r2 = float(r2_score(y_true, y_pred))
    return {
        "mae": round(mae, 3),
        "rmse": round(rmse, 3),
        "r2": round(r2, 4),
    }


def train_and_evaluate() -> dict[str, Any]:
    """Train Linear Regression & Random Forest Regression, evaluate both, and save artifacts."""
    rows = generate_synthetic_dataset()
    save_dataset_csv(rows)

    x, y = rows_to_arrays(rows)
    x_train, x_test, y_train, y_test = train_test_split(
        x, y, test_size=0.2, random_state=42
    )

    linear_pipeline = Pipeline(
        [
            ("preprocessor", build_preprocessor()),
            ("regressor", LinearRegression()),
        ]
    )
    rf_pipeline = Pipeline(
        [
            ("preprocessor", build_preprocessor()),
            (
                "regressor",
                RandomForestRegressor(
                    n_estimators=120,
                    max_depth=14,
                    min_samples_leaf=2,
                    random_state=42,
                    n_jobs=-1,
                ),
            ),
        ]
    )

    linear_pipeline.fit(x_train, y_train)
    rf_pipeline.fit(x_train, y_train)

    linear_metrics = evaluate_model(y_test, linear_pipeline.predict(x_test))
    rf_metrics = evaluate_model(y_test, rf_pipeline.predict(x_test))

    best_model_key = (
        "random_forest" if rf_metrics["rmse"] <= linear_metrics["rmse"] else "linear_regression"
    )
    best_model_name = (
        "Random Forest Regression"
        if best_model_key == "random_forest"
        else "Linear Regression"
    )

    metrics_payload = {
        "datasetSamples": len(rows),
        "trainSamples": len(x_train),
        "testSamples": len(x_test),
        "features": FEATURE_COLUMNS,
        "bestModel": best_model_name,
        "bestModelKey": best_model_key,
        "linearRegression": linear_metrics,
        "randomForest": rf_metrics,
    }

    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {
            "linear_regression": linear_pipeline,
            "random_forest": rf_pipeline,
            "best_model_key": best_model_key,
            "metrics": metrics_payload,
        },
        MODELS_PATH,
    )
    METRICS_PATH.write_text(json.dumps(metrics_payload, indent=2), encoding="utf-8")
    return metrics_payload


if __name__ == "__main__":
    summary = train_and_evaluate()
    print(json.dumps(summary, indent=2))
