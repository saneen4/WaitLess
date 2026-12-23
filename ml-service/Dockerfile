FROM python:3.11-slim
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    WAITLESS_ENABLE_YOLO=false \
    PORT=8000

COPY requirements-cloud.txt .
RUN pip install --no-cache-dir -r requirements-cloud.txt

COPY train.py app.py ./
COPY data/wait_history.csv ./data/wait_history.csv

# Train during build so models.joblib matches the installed scikit-learn version
RUN python train.py

EXPOSE 8000
CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT:-8000}"]
