@echo off
setlocal
title Cashvapas
cd /d "%~dp0"
if not exist package.json (
  echo Unzip the whole folder first, then open start-windows.bat inside it.
  goto :failed
)
set "NODE_V=v22.24.0"
set "NODE_DIR=%~dp0.local\node-%NODE_V%-win-x64"
if not exist "%NODE_DIR%\node.exe" (
  echo Getting Node.js. This happens only once...
  if not exist .local mkdir .local
  curl.exe -fL --retry 3 -o .local\node.zip "https://nodejs.org/dist/%NODE_V%/node-%NODE_V%-win-x64.zip" || goto :failed
  "%SystemRoot%\System32\tar.exe" -xf .local\node.zip -C .local || goto :failed
  del .local\node.zip
)
set "PATH=%NODE_DIR%;%PATH%"
if not exist "%SystemRoot%\System32\msvcp140.dll" goto :runtime
if not exist "%SystemRoot%\System32\vcruntime140_1.dll" goto :runtime
goto :parts
:runtime
echo The database needs a free Microsoft part. Choose Yes if Windows asks for permission...
curl.exe -fL --retry 3 -o .local\vc_redist.exe "https://aka.ms/vs/17/release/vc_redist.x64.exe" || goto :failed
start "" /wait .local\vc_redist.exe /install /passive /norestart
:parts
echo Getting the parts Cashvapas needs. The first time takes a few minutes...
call npx.cmd --yes pnpm@10.28.0 install --frozen-lockfile || goto :failed
call npx.cmd --yes pnpm@10.28.0 run local %* || goto :failed
exit /b 0
:failed
echo.
echo Cashvapas stopped. If you did not stop it yourself, copy the lines above and send them for help.
if not defined CI pause
exit /b 1
