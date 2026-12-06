@echo off
rem detener.bat - Apaga la plataforma (libera la PC). Vuelve sola al reiniciar, o con encender.bat.
setlocal
cd /d "%~dp0.."
set "TAREA=MultiagentContentCreation"
set "VBS=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\%TAREA%.vbs"
set "URL=http://localhost:8000/"
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'pythonw.exe' -and $_.CommandLine -like '*servir.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
echo Plataforma detenida.
timeout /t 2 /nobreak >nul
