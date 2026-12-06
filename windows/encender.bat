@echo off
rem encender.bat - Enciende la plataforma ahora (si estaba detenida) y abre el navegador.
setlocal
cd /d "%~dp0.."
set "TAREA=MultiagentContentCreation"
set "VBS=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\%TAREA%.vbs"
set "URL=http://localhost:8000/"

if not exist "%VBS%" (
  echo Todavia no esta instalada: corre primero windows\instalar.bat.
  pause
  exit /b 1
)
curl -s -o nul %URL%
if errorlevel 1 wscript "%VBS%"
echo Esperando a que responda (la primera vez tarda un poco)...
for /l %%i in (1,1,90) do (
  curl -s -o nul %URL% && goto listo
  timeout /t 1 /nobreak >nul
)
echo No respondio en 90 segundos. Mira backend\datos\servidor.log para ver el error.
pause
exit /b 1
:listo
start "" %URL%
