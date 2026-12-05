@echo off
rem iniciar.bat - Arranca la plataforma con un doble clic (P1).
rem Levanta el backend en modo real (puerto 8000) y el frontend (puerto 5173) en dos ventanas
rem y abre el navegador. Si alguno ya esta corriendo, no lo vuelve a levantar.
rem Para cerrar todo: cerrar las dos ventanas "Backend" y "Frontend".
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
  echo No encuentro el entorno de Python en .venv. Crealo primero ^(python -m venv .venv^).
  pause
  exit /b 1
)
if not exist ".env" (
  echo Falta el archivo .env en la raiz ^(con GROQ_API_KEY^). Sin el, el modo real no arranca.
  pause
  exit /b 1
)
if not exist "frontend\node_modules" (
  echo Instalando dependencias del frontend ^(solo la primera vez^)...
  pushd frontend
  call npm install
  popd
)

curl -s -o nul http://127.0.0.1:8000/api/aprendizaje
if errorlevel 1 (
  echo Levantando el backend en modo real...
  rem "real&&" sin espacio: si no, el valor quedaria "real " con un espacio al final.
  start "Backend (modo real)" /D "%~dp0backend" cmd /k "set MODO_RUN=real&& ..\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000"
) else (
  echo El backend ya estaba corriendo.
)

curl -s -o nul http://localhost:5173/
if errorlevel 1 (
  echo Levantando el frontend...
  start "Frontend" /D "%~dp0frontend" cmd /k "npm run dev"
) else (
  echo El frontend ya estaba corriendo.
)

echo Esperando a que los dos respondan...
for /l %%i in (1,1,120) do (
  curl -s -o nul http://127.0.0.1:8000/api/aprendizaje && curl -s -o nul http://localhost:5173/ && goto listo
  timeout /t 1 /nobreak >nul
)
echo No respondieron en 2 minutos: mira los mensajes de las ventanas "Backend" y "Frontend".
pause
exit /b 1

:listo
echo Listo. Abriendo http://localhost:5173/
start "" http://localhost:5173/
endlocal
