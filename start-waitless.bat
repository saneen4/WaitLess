@echo off
setlocal
set "ROOT=%~dp0"

if exist "C:\Program Files\Java\jdk-25.0.5.0.2" (
    set "JAVA_HOME=C:\Program Files\Java\jdk-25.0.5.0.2"
)
if defined JAVA_HOME (
    set "PATH=%JAVA_HOME%\bin;%PATH%"
)

echo Starting WaitLess...
echo.

netstat -ano | findstr ":8000 " | findstr "LISTENING" >nul 2>&1
if errorlevel 1 (
    echo [1/3] Starting ML service on port 8000...
    start "WaitLess ML Service (8000)" /D "%ROOT%ml-service" cmd /k ".venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000"
) else (
    echo [1/3] ML service is already running on port 8000.
)

netstat -ano | findstr ":8080 " | findstr "LISTENING" >nul 2>&1
if errorlevel 1 (
    echo [2/3] Starting Spring Boot backend on port 8080...
    start "WaitLess Backend (8080)" /D "%ROOT%backend" cmd /k "mvnw.cmd spring-boot:run"
) else (
    echo [2/3] Spring Boot backend is already running on port 8080.
)

netstat -ano | findstr ":5173 " | findstr "LISTENING" >nul 2>&1
if errorlevel 1 (
    echo [3/3] Starting React frontend on port 5173...
    start "WaitLess Frontend (5173)" /D "%ROOT%frontend" cmd /k "npm.cmd run dev"
) else (
    echo [3/3] React frontend is already running on port 5173.
)

echo.
echo Waiting for WaitLess servers to finish starting...
powershell -NoProfile -Command "$deadline = (Get-Date).AddSeconds(60); while ((Get-Date) -lt $deadline) { try { $fe = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://localhost:5173; $be = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://localhost:8080/api/services; if ($fe.StatusCode -eq 200 -and $be.StatusCode -eq 200) { break } } catch {}; Start-Sleep -Seconds 2 }"

echo Opening http://localhost:5173 in your browser...
start "" "http://localhost:5173"
echo.
echo WaitLess is ready! Use stop-waitless.bat or close the three server windows when done.
timeout /t 4 >nul
