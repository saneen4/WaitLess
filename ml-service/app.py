"""FastAPI microservice for WaitLess waiting-time prediction and model comparison."""

from __future__ import annotations

from contextlib import asynccontextmanager
import base64
import importlib.util
import io
import os
from typing import Any

import cv2
import joblib
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, ImageOps
from pydantic import BaseModel, Field

from train import (
    ARTIFACTS_DIR,
    CATEGORY_DEFAULT_DURATION,
    MODELS_PATH,
    normalize_category,
    train_and_evaluate,
)

MODEL_BUNDLE: dict[str, Any] = {}
YOLO_MODEL: Any = None
YOLO_WEIGHTS_PATH = ARTIFACTS_DIR / "yolov8n.pt"
MAX_CROWD_IMAGE_BYTES = 8 * 1024 * 1024


def is_yolo_enabled() -> bool:
    flag = os.getenv("WAITLESS_ENABLE_YOLO", "true").strip().lower()
    if flag in {"0", "false", "no", "off"}:
        return False
    return importlib.util.find_spec("ultralytics") is not None


def load_yolo_model() -> Any:
    if not is_yolo_enabled():
        raise HTTPException(
            status_code=503,
            detail="YOLOv8n vision is disabled on this low-memory cloud tier.",
        )
    global YOLO_MODEL
    if YOLO_MODEL is None:
        from ultralytics import YOLO

        ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
        YOLO_MODEL = YOLO(str(YOLO_WEIGHTS_PATH))
    return YOLO_MODEL


def load_or_train_models() -> dict[str, Any]:
    if not MODELS_PATH.exists():
        train_and_evaluate()
    return joblib.load(MODELS_PATH)


@asynccontextmanager
async def lifespan(_: FastAPI):
    global MODEL_BUNDLE
    MODEL_BUNDLE = load_or_train_models()
    yield


app = FastAPI(
    title="WaitLess ML Prediction Service",
    description="Predicts waiting time using Scikit-learn Linear Regression and Random Forest Regression.",
    version="1.0.0",
    lifespan=lifespan,
)

_cors_raw = os.getenv("CORS_ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:8080")
_cors_origins = [origin.strip() for origin in _cors_raw.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins or ["http://localhost:5173", "http://localhost:8080"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


class LocalSample(BaseModel):
    queueLoad: float = Field(ge=0)
    waitMinutes: float = Field(ge=0, le=240)


class PredictWaitRequest(BaseModel):
    category: str = "restaurant"
    queueSize: int = Field(default=0, ge=0, le=500)
    staffCapacity: int = Field(default=1, ge=0, le=200)
    avgServiceDurationMinutes: float | None = Field(default=None, gt=0, le=180)
    hourOfDay: int = Field(default=12, ge=0, le=23)
    dayOfWeek: int = Field(default=0, ge=0, le=6)
    recentQueueChange: int = Field(default=0, ge=-100, le=100)
    historicalSamples: list[LocalSample] = Field(default_factory=list)


def clamp_minutes(value: float) -> int:
    return int(max(0, min(240, round(value))))


def estimate_local_regression(
    samples: list[LocalSample], queue_size: int, staff_capacity: int
) -> float | None:
    if len(samples) < 3:
        return None
    x = np.array([s.queueLoad for s in samples], dtype=float)
    y = np.array([s.waitMinutes for s in samples], dtype=float)
    denom = len(samples) * np.sum(x * x) - np.sum(x) ** 2
    slope = 0.0 if abs(denom) < 1e-6 else (len(samples) * np.sum(x * y) - np.sum(x) * np.sum(y)) / denom
    intercept = (np.sum(y) - slope * np.sum(x)) / len(samples)
    load = queue_size / max(1, staff_capacity)
    return float(max(0.0, min(240.0, intercept + slope * load)))


@app.get("/health")
def health() -> dict[str, Any]:
    bundle = MODEL_BUNDLE or load_or_train_models()
    metrics = bundle["metrics"]
    return {
        "status": "ok",
        "bestModel": metrics["bestModel"],
        "datasetSamples": metrics["datasetSamples"],
        "yoloEnabled": is_yolo_enabled(),
    }


@app.get("/metrics")
def metrics() -> dict[str, Any]:
    bundle = MODEL_BUNDLE or load_or_train_models()
    return bundle["metrics"]


@app.post("/retrain")
def retrain() -> dict[str, Any]:
    global MODEL_BUNDLE
    metrics_payload = train_and_evaluate()
    MODEL_BUNDLE = joblib.load(MODELS_PATH)
    return {"status": "retrained", "metrics": metrics_payload}


@app.post("/predict")
def predict(request: PredictWaitRequest) -> dict[str, Any]:
    bundle = MODEL_BUNDLE or load_or_train_models()
    category = normalize_category(request.category)
    capacity = max(1, request.staffCapacity)
    duration = (
        float(request.avgServiceDurationMinutes)
        if request.avgServiceDurationMinutes is not None
        else CATEGORY_DEFAULT_DURATION[category]
    )

    feature_row = np.array(
        [
            [
                category,
                request.queueSize,
                capacity,
                duration,
                request.hourOfDay,
                request.dayOfWeek,
                request.recentQueueChange,
            ]
        ],
        dtype=object,
    )

    lr_raw = float(bundle["linear_regression"].predict(feature_row)[0])
    rf_raw = float(bundle["random_forest"].predict(feature_row)[0])

    if request.queueSize == 0:
        lr_pred = 0
        rf_pred = 0
        suggested_minutes = 0
    else:
        lr_pred = clamp_minutes(lr_raw)
        rf_pred = clamp_minutes(rf_raw)
        best_key = bundle["best_model_key"]
        base_pred = rf_raw if best_key == "random_forest" else lr_raw
        local_pred = estimate_local_regression(
            request.historicalSamples, request.queueSize, capacity
        )
        if local_pred is not None:
            suggested_minutes = clamp_minutes(0.65 * base_pred + 0.35 * local_pred)
        else:
            suggested_minutes = clamp_minutes(base_pred)

    metrics_payload = bundle["metrics"]
    local_count = len(request.historicalSamples)
    if request.queueSize == 0:
        message = (
            f"Queue is empty (0 waiting). {metrics_payload['bestModel']} "
            "evaluated across historical patterns."
        )
    elif local_count >= 3:
        message = (
            f"Predicted by {metrics_payload['bestModel']} and calibrated with "
            f"{local_count} completed local records."
        )
    else:
        message = (
            f"Predicted by {metrics_payload['bestModel']} using queue size, capacity, "
            "time of day, day of week, and recent queue changes."
        )

    return {
        "predictedWaitMinutes": suggested_minutes,
        "modelUsed": metrics_payload["bestModel"],
        "localSamplesUsed": local_count,
        "message": message,
        "disclaimer": "Estimated waiting time only; actual waiting time may vary.",
        "featuresUsed": {
            "category": category,
            "queueSize": request.queueSize,
            "staffCapacity": capacity,
            "avgServiceDurationMinutes": round(duration, 1),
            "hourOfDay": request.hourOfDay,
            "dayOfWeek": request.dayOfWeek,
            "recentQueueChange": request.recentQueueChange,
        },
        "comparison": {
            "linearRegression": {
                **metrics_payload["linearRegression"],
                "predictedMinutes": lr_pred,
            },
            "randomForest": {
                **metrics_payload["randomForest"],
                "predictedMinutes": rf_pred,
            },
        },
    }


@app.post("/detect-crowd")
async def detect_crowd(
    image: UploadFile = File(...),
    confidence: float = Form(0.35),
) -> dict[str, Any]:
    """Detect people in an uploaded camera/CCTV snapshot and return annotated preview + count."""
    if not (0.1 <= confidence <= 0.9):
        raise HTTPException(status_code=400, detail="Confidence must be between 0.1 and 0.9.")

    raw_bytes = await image.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded image is empty.")
    if len(raw_bytes) > MAX_CROWD_IMAGE_BYTES:
        raise HTTPException(status_code=400, detail="Image exceeds the 8 MB limit.")

    try:
        pil_image = Image.open(io.BytesIO(raw_bytes))
        pil_image = ImageOps.exif_transpose(pil_image).convert("RGB")
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Could not decode uploaded image.") from exc

    rgb = np.array(pil_image)
    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    height, width = bgr.shape[:2]
    if width > 1200:
        scale = 1200.0 / width
        width = 1200
        height = max(1, int(round(height * scale)))
        bgr = cv2.resize(bgr, (width, height), interpolation=cv2.INTER_AREA)

    yolo = load_yolo_model()
    results = yolo.predict(source=bgr, classes=[0], conf=confidence, verbose=False)
    annotated = bgr.copy()
    detections: list[dict[str, Any]] = []

    if results:
        boxes = results[0].boxes
        if boxes is not None:
            for box in boxes:
                x1, y1, x2, y2 = [int(round(v)) for v in box.xyxy[0].tolist()]
                conf_val = float(box.conf[0].item())
                detections.append({
                    "confidence": round(conf_val, 3),
                    "box": [x1, y1, x2, y2],
                })
                cv2.rectangle(annotated, (x1, y1), (x2, y2), (56, 118, 45), 2)
                label = f"Person {int(round(conf_val * 100))}%"
                (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 1)
                top_y = max(th + 8, y1)
                cv2.rectangle(
                    annotated,
                    (x1, top_y - th - 8),
                    (x1 + tw + 10, top_y),
                    (27, 59, 43),
                    -1,
                )
                cv2.putText(
                    annotated,
                    label,
                    (x1 + 5, top_y - 4),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.5,
                    (255, 255, 255),
                    1,
                    cv2.LINE_AA,
                )

    ok, encoded = cv2.imencode(".jpg", annotated, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
    if not ok:
        raise HTTPException(status_code=500, detail="Could not encode annotated image.")

    data_url = "data:image/jpeg;base64," + base64.b64encode(encoded.tobytes()).decode("ascii")
    return {
        "detectedPeople": len(detections),
        "confidenceThreshold": round(confidence, 2),
        "annotatedImageDataUrl": data_url,
        "imageWidth": width,
        "imageHeight": height,
        "detections": detections,
    }


def blur_person_heads(bgr: np.ndarray, confidence: float = 0.35) -> tuple[np.ndarray, int]:
    """Blur the upper head/face region of each detected person for privacy."""
    yolo = load_yolo_model()
    results = yolo.predict(source=bgr, classes=[0], conf=confidence, verbose=False)
    output = bgr.copy()
    blurred_count = 0
    if not results or results[0].boxes is None:
        return output, 0

    img_h, img_w = output.shape[:2]
    for box in results[0].boxes:
        x1, y1, x2, y2 = [int(round(v)) for v in box.xyxy[0].tolist()]
        bw = max(1, x2 - x1)
        bh = max(1, y2 - y1)
        head_top = max(0, y1)
        head_h = max(16, int(round(bh * 0.28)))
        head_bot = min(img_h, y1 + head_h)
        cx = (x1 + x2) // 2
        cy = (head_top + head_bot) // 2
        rx = max(10, int(round(min(bw * 0.36, head_h * 0.60))))
        ry = max(12, int(round(max(1, head_bot - head_top) * 0.55)))
        rx1, ry1 = max(0, cx - rx), max(0, cy - ry)
        rx2, ry2 = min(img_w, cx + rx), min(img_h, cy + ry)
        roi = output[ry1:ry2, rx1:rx2]
        if roi.size == 0:
            continue

        roi_h, roi_w = roi.shape[:2]
        small_w = max(4, roi_w // 10)
        small_h = max(4, roi_h // 10)
        pixelated = cv2.resize(roi, (small_w, small_h), interpolation=cv2.INTER_LINEAR)
        pixelated = cv2.resize(pixelated, (roi_w, roi_h), interpolation=cv2.INTER_NEAREST)
        k = max(15, ((min(roi_w, roi_h) // 2) | 1))
        blurred = cv2.GaussianBlur(pixelated, (k, k), 0)

        mask = np.zeros((roi_h, roi_w), dtype=np.float32)
        cv2.ellipse(
            mask,
            (roi_w // 2, roi_h // 2),
            (max(1, roi_w // 2), max(1, roi_h // 2)),
            0,
            0,
            360,
            1.0,
            -1,
        )
        mask = cv2.GaussianBlur(mask, (9, 9), 0)[:, :, None]
        output[ry1:ry2, rx1:rx2] = (blurred * mask + roi * (1.0 - mask)).astype(np.uint8)
        blurred_count += 1

    return output, blurred_count


@app.post("/blur-faces")
async def blur_faces(
    image: UploadFile = File(...),
    confidence: float = Form(0.35),
) -> dict[str, Any]:
    """Anonymize people's faces/heads in a cropped waiting-area CCTV snapshot."""
    if not (0.1 <= confidence <= 0.9):
        raise HTTPException(status_code=400, detail="Confidence must be between 0.1 and 0.9.")

    raw_bytes = await image.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded image is empty.")
    if len(raw_bytes) > MAX_CROWD_IMAGE_BYTES:
        raise HTTPException(status_code=400, detail="Image exceeds the 8 MB limit.")

    try:
        pil_image = Image.open(io.BytesIO(raw_bytes))
        pil_image = ImageOps.exif_transpose(pil_image).convert("RGB")
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Could not decode uploaded image.") from exc

    rgb = np.array(pil_image)
    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    height, width = bgr.shape[:2]
    if width > 960:
        scale = 960.0 / width
        width = 960
        height = max(1, int(round(height * scale)))
        bgr = cv2.resize(bgr, (width, height), interpolation=cv2.INTER_AREA)

    anonymized, blurred_count = blur_person_heads(bgr, confidence=confidence)
    ok, encoded = cv2.imencode(".jpg", anonymized, [int(cv2.IMWRITE_JPEG_QUALITY), 82])
    if not ok:
        raise HTTPException(status_code=500, detail="Could not encode anonymized image.")

    data_url = "data:image/jpeg;base64," + base64.b64encode(encoded.tobytes()).decode("ascii")
    return {
        "blurredPeople": blurred_count,
        "imageDataUrl": data_url,
        "imageWidth": width,
        "imageHeight": height,
    }
