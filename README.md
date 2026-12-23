# WaitLess

Real-time crowd, queue, and wait-time visibility platform for **Restaurants**, **Clinics**, **Barber Shops**, and **Faculty Cabins**.

Built as an MCA Semester-III Minor Project (CA34) at the **Department of Computer Science, Jamia Millia Islamia, New Delhi**.

## Features
- **Live Availability Discovery:** Browse open places with area presets, GPS Haversine distance sorting, shortest-wait filtering, and color-coded **OpenStreetMap + Leaflet** pins (5-second auto-refresh).
- **Domain-Tailored Interfaces:**
  - **Restaurants:** Per-table & per-seat live map, stacked Table Status & Groups in Queue, Enter-to-queue, bulk Fill/Clear controls.
  - **Clinics:** Graphical patient queue icons, available doctor count, and optional doctor **name & specialization** roster (persists across closing).
  - **Barber Shops:** Ultra-simple `BARBERS AVAILABLE` count (`+1`/`-1` steppers) and walk-in queue.
  - **Faculty Cabins:** Live `In cabin` / `Not in cabin` status and schedule/plan notes.
- **AI Wait-Time Estimation:** FastAPI microservice comparing Linear Regression (`MAE 21.37`, `R² 0.7581`) vs. **Random Forest Regression** (`MAE 6.04`, `R² 0.9741`) on 1,800 samples, calibrated with each venue's own real-time observations.
- **Scoped 5s CCTV + Automatic Face Blurring:** Waiting-area cropper with **YOLOv8n + OpenCV** pixelation & feathered Gaussian blur *(local / high-memory deployment; fails safely on low-memory free cloud tiers)*.
- **Security:** Spring Security with BCrypt password hashing, server-side HTTP sessions, CORS, and CSRF tokens (`X-CSRF-TOKEN`).

## Architecture
| Service | Stack | Local Port |
| :--- | :--- | :---: |
| **Frontend** | React 19 + Vite + Leaflet/OpenStreetMap | `5173` |
| **Backend** | Java 25 · Spring Boot 4.1.2 · Spring Security · JPA | `8080` |
| **ML & Vision** | Python FastAPI · Scikit-Learn · OpenCV · YOLOv8n | `8000` |
| **Database** | MySQL 8.0 (or TiDB Cloud Serverless in cloud) | `3306` |

## Local Setup

1. **Database:** Create a MySQL database named `waitless`.
2. **Backend config:** Copy `backend/src/main/resources/application-local.properties.example` to `backend/src/main/resources/application-local.properties` and set your MySQL username & password.
3. **Run all services:** Double-click `start-waitless.bat` on Windows (or start each service manually):
   - ML service: `cd ml-service && .venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000`
   - Backend: `cd backend && mvnw.cmd spring-boot:run`
   - Frontend: `cd frontend && npm run dev`
4. Open `http://localhost:5173/`.

## Free Cloud Deployment (No Credit Card)

WaitLess ships ready for a **$0/month** stack using **TiDB Cloud Starter** + **Render Free** + **Vercel**:

1. **Push this repository to GitHub.**
2. **Database — TiDB Cloud Starter (Free, MySQL-compatible):**
   - Create a free Starter cluster (no credit card) and create database `waitless`.
   - Copy the host, username, and password to build your JDBC URL:
     ```
     jdbc:mysql://<HOST>:4000/waitless?sslMode=VERIFY_IDENTITY&enabledTLSProtocols=TLSv1.2,TLSv1.3
     ```
3. **Backend & ML — Render Free (Docker):**
   - In Render, click **New → Blueprint** and select this GitHub repo (`render.yaml` configures both `waitless-ml` and `waitless-backend` on the free tier).
   - Fill in the prompted env vars:
     - `waitless-backend`: `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `CORS_ALLOWED_ORIGINS` (your Vercel URL, e.g. `https://waitless.vercel.app`), and verify `ML_SERVICE_URL` matches your actual `waitless-ml` URL.
     - `waitless-ml`: `CORS_ALLOWED_ORIGINS` (your Render backend URL + Vercel URL).
   - *Note:* Render Free provides 512 MB RAM, so `ml-service/Dockerfile` installs `requirements-cloud.txt` (`WAITLESS_ENABLE_YOLO=false`) — AI wait-time prediction runs live, while YOLOv8n face blurring safely returns `503` instead of crashing.
4. **Frontend — Vercel (Free):**
   - Update `destination` in `frontend/vercel.json` to your actual Render backend URL (`https://<your-backend>.onrender.com/api/:path*`).
   - Import the repo in Vercel with **Root Directory:** `frontend`, **Framework:** `Vite`, and env var **`VITE_API_BASE_URL=`** (empty string — enables same-origin `/api/*` cookie proxy).
   - Deploy!

> **Tip:** Free Render services sleep after 15 minutes of inactivity, so the first request after idle takes ~30–50 seconds to wake up.

## Author
- **Saneen V** (Roll No.: `25MCA045`, Enrollment No.: `25-00961`)
- Internal Supervisor: **Dr. Jahiruddin**
- Project Co-ordinator: **Dr. Monica Mehrotra**
- Department of Computer Science, Jamia Millia Islamia, New Delhi
