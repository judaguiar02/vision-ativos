@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Vision Core - Testar o sistema
echo.
echo  Vision Core - Inventario de Ativos
echo  Preparando o sistema (na primeira vez leva alguns minutos)...
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo  O Node.js nao esta instalado.
  echo  Instale pelo site nodejs.org ^(versao LTS^) e depois abra este arquivo de novo.
  start https://nodejs.org
  pause
  exit /b
)
if not exist node_modules call npm install
call npm run build
echo.
echo  Abrindo o sistema no navegador. NAO feche esta janela enquanto estiver usando.
start "" http://localhost:5000
call npx --yes serve public -l 5000
pause
