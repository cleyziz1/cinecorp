@echo off
cd /d "%~dp0"
set PORT=4173
curl.exe --silent --fail http://127.0.0.1:4173/api/me >nul
if not errorlevel 1 goto abrir
if not exist node_modules call npm ci
if not exist streams.json call npm run catalog
if not exist dist\index.html call npm run build
if not exist streams.json goto erro
if not exist dist\index.html goto erro
start "Cine Pompeia" /min node server.mjs
for /l %%i in (1,1,20) do (
  timeout /t 1 /nobreak >nul
  curl.exe --silent --fail http://127.0.0.1:4173/api/me >nul && goto abrir
)
:erro
echo Falha ao iniciar. Confira o Node.js e a porta 4173.
pause
exit /b 1
:abrir
start "" http://127.0.0.1:4173/
