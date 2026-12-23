# WaitLess

**Know the Wait. Save the Time.**

WaitLess is a real-time crowd and queue management platform designed to help people check crowd levels, queue status, and estimated waiting times before visiting a place.

It supports Restaurants, Clinics, Barber Shops, and Faculty Cabins, providing domain-specific interfaces to manage availability and waiting queues efficiently.

## Key Features

### 1. Live Availability Discovery
- Browse nearby restaurants, clinics, barber shops, and faculty cabins.
- View available services and current waiting conditions.
- Find places using GPS-based distance calculation.
- Filter places based on shortest waiting time.
- Interactive maps using Leaflet and OpenStreetMap.
- Automatic availability updates every 5 seconds.

### 2. Domain-Specific Queue Management

**Restaurants**
- Live table and seat availability map.
- View table status and groups waiting in the queue.
- Enter the queue directly.
- Bulk table fill and clear controls.
- Monitor restaurant occupancy.

**Clinics**
- Graphical patient queue representation.
- Display available doctor count.
- Maintain doctor names and specializations.
- Monitor patient waiting status.
- Doctor information persists even after closing.

**Barber Shops**
- Simple barber availability counter.
- Increase or decrease available barbers using controls.
- Walk-in queue management.
- View current service availability.

**Faculty Cabins**
- Real-time faculty availability status.
- Check whether a faculty member is in or out of the cabin.
- Display schedules and additional availability notes.

### 3. AI-Based Waiting Time Prediction
- Machine Learning-based waiting time estimation.
- FastAPI-powered prediction service.
- Compares Linear Regression and Random Forest Regression.
- Uses historical data and real-time venue observations for calibration.
- Helps users estimate how long they may need to wait.

### 4. CCTV Monitoring and Privacy Protection
- Scoped waiting-area CCTV monitoring.
- YOLOv8n-based person detection.
- Automatic face blurring using OpenCV.
- Pixelation and feathered Gaussian blur for privacy protection.
- Designed to fail safely when sufficient computing resources are unavailable.

### 5. Security and Authentication
- User authentication and authorization.
- Spring Security integration.
- BCrypt password hashing.
- Server-side HTTP session management.
- CSRF token protection.
- Configurable Cross-Origin Resource Sharing (CORS).
- HTTP-only session cookies.

## Technology Stack

| Component | Technologies |
|---|---|
| Frontend | React 19, Vite, JavaScript, CSS |
| Maps | Leaflet, OpenStreetMap |
| Backend | Java 25, Spring Boot 4.1.2 |
| Security | Spring Security, BCrypt, CSRF |
| Database | MySQL 8.0 / TiDB Cloud |
| Machine Learning | Python, Scikit-Learn |
| ML API | FastAPI |
| Computer Vision | OpenCV, YOLOv8n |
| Deployment | GitHub, Render, Vercel, TiDB Cloud |
| Build Tool | Maven, npm |

## System Architecture

WaitLess follows a multi-service architecture consisting of a frontend, backend, machine learning service, and database.

```text
                 USER
                   |
                   v
          REACT FRONTEND
          (Vite + Leaflet)
                   |
                   v
          SPRING BOOT API
          (Security + JPA)
             /          \
            /            \
           v              v
      MYSQL DATABASE    ML SERVICE
      (TiDB Cloud)      (FastAPI)
                           |
                     Scikit-Learn
                     OpenCV + YOLO
```

## Local Installation and Setup

### Prerequisites
- Java JDK
- Node.js and npm
- Python
- MySQL
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/saneen4/WaitLess.git
cd WaitLess
```

### 2. Configure the Database

Create a MySQL database:

```sql
CREATE DATABASE waitless;
```

Configure the database credentials in the local Spring Boot configuration file.

### 3. Start the Application

On Windows, run:

```bash
start-waitless.bat
```

Alternatively, start each service separately.

**ML Service**

```bash
cd ml-service
.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000
```

**Backend**

```bash
cd backend
mvnw.cmd spring-boot:run
```

**Frontend**

```bash
cd frontend
npm install
npm run dev
```

### 4. Access WaitLess

Open the application in your browser:

```text
http://localhost:5173/
```

## Cloud Deployment

WaitLess supports a multi-platform cloud deployment architecture.

| Service | Deployment Platform |
|---|---|
| Source Code | GitHub |
| Frontend | Vercel |
| Backend | Render |
| ML Service | Render |
| Database | TiDB Cloud Starter |

The repository includes a `render.yaml` Blueprint configuration for deploying the backend and ML services.

Refer to the configuration files in the repository for deployment-specific environment variables and instructions.

**Note:** Free cloud hosting plans may have resource limitations and inactivity-related delays. YOLO-based face blurring may require a higher-memory deployment environment.

## Project Highlights

- Real-time availability and queue monitoring.
- Multiple domain-specific queue management interfaces.
- AI-powered waiting time estimation.
- Interactive geographical discovery.
- Privacy-conscious CCTV monitoring.
- Secure authentication and session management.
- Cloud-ready multi-service architecture.

---

**WaitLess — Spend Less Time Waiting, More Time Living.**
