@echo off
setlocal
echo Stopping WaitLess servers on ports 5173, 8080, and 8000...
powershell -NoProfile -Command "$pids = Get-NetTCPConnection -LocalPort 5173,8080,8000 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique; if ($pids) { foreach ($procId in $pids) { try { Stop-Process -Id $procId -Force -ErrorAction Stop; Write-Host ('Stopped PID ' + $procId) } catch {} } } else { Write-Host 'No WaitLess servers are currently listening.' }"
echo Done.
timeout /t 3 >nul
