@echo off
rem quitar.bat - Deshace instalar.bat: apaga la plataforma y quita el arranque automatico.
setlocal
cd /d "%~dp0.."
set "TAREA=MultiagentContentCreation"
set "VBS=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\%TAREA%.vbs"
set "URL=http://localhost:8000/"
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'pythonw.exe' -and $_.CommandLine -like '*servir.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
if exist "%VBS%" del "%VBS%"
echo Listo: ya no arranca sola. Para volver a dejarla encendida, corre windows\instalar.bat.
timeout /t 3 /nobreak >nul
