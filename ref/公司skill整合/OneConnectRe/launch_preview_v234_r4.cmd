@echo off
setlocal
set "release=%~dp0analysis\v232_online_candidate\release_aha_v234_final_r4"
if not exist "%release%\index.html" (
  echo V234 R4 preview is missing.
  pause
  exit /b 1
)
set "python=C:\Program Files\Python312\python.exe"
if not exist "%python%" set "python=python"
echo Preview: http://127.0.0.1:18771/index.html
"%python%" -m http.server 18771 --bind 127.0.0.1 --directory "%release%"
