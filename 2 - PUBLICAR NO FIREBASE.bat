@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Vision Core - Publicar no Firebase
where node >nul 2>nul
if errorlevel 1 (
  echo  O Node.js nao esta instalado. Instale pelo site nodejs.org e abra este arquivo de novo.
  start https://nodejs.org
  pause
  exit /b
)
findstr /c:"apiKey: \"\"" public\config.js >nul
if not errorlevel 1 (
  echo  Antes de publicar, a configuracao do Firebase precisa estar no arquivo public\config.js.
  echo  Veja o passo a passo no LEIAME.md ou peca ajuda ao Claude.
  pause
  exit /b
)
if not exist node_modules call npm install
echo  Se o navegador abrir, entre com a conta Google do projeto Firebase.
call npx firebase login
call npm run deploy
echo.
echo  Pronto! O endereco do sistema aparece acima, na linha Hosting URL.
pause
