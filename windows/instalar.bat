@echo off
rem instalar.bat - Deja la plataforma SIEMPRE ENCENDIDA (S2): arranca sola al iniciar Windows, sin ventanas.
setlocal
cd /d "%~dp0.."
set "TAREA=MultiagentContentCreation"
set "VBS=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\%TAREA%.vbs"
set "URL=http://localhost:8000/"

if not exist ".venv\Scripts\pythonw.exe" (
  echo No encuentro .venv\Scripts\pythonw.exe. Crea el entorno de Python primero.
  pause
  exit /b 1
)
if not exist ".env" (
  echo Falta el archivo .env en la raiz ^(con GROQ_API_KEY^).
  pause
  exit /b 1
)
if not exist "frontend\node_modules" (
  echo Instalando dependencias del frontend ^(solo la primera vez^)...
  pushd frontend
  call npm install
  popd
)
echo Compilando la pagina...
pushd frontend
call npm run build
if errorlevel 1 (
  popd
  echo La compilacion fallo: revisa los mensajes de arriba.
  pause
  exit /b 1
)
popd

echo Creando el arranque automatico en la carpeta Inicio de Windows...
> "%VBS%" echo ' Arranca MultiagentContentCreation sin ventana (lo crea windows\instalar.bat; se quita con quitar.bat).
>> "%VBS%" echo CreateObject("WScript.Shell").Run """%CD%\.venv\Scripts\pythonw.exe"" ""%CD%\backend\servir.py""", 0, False

powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'pythonw.exe' -and $_.CommandLine -like '*servir.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
timeout /t 2 /nobreak >nul
curl -s -o nul %URL%
if not errorlevel 1 (
  echo El puerto 8000 lo usa otro servidor ^(seguramente las ventanas de iniciar.bat^). Cerralas y volve a correr instalar.bat.
  pause
  exit /b 1
)
wscript "%VBS%"
echo Esperando a que responda (la primera vez tarda un poco)...
for /l %%i in (1,1,90) do (
  curl -s -o nul %URL% && goto listo
  timeout /t 1 /nobreak >nul
)
echo No respondio en 90 segundos. Mira backend\datos\servidor.log para ver el error.
pause
exit /b 1
:listo
echo Listo. Desde ahora se enciende sola al iniciar Windows. Abri %URL% cuando quieras.
start "" %URL%
