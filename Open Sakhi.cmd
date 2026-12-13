@echo off
setlocal
set "ELECTRON_RUN_AS_NODE="
set "FF_DEV="
set "SAKHI_EXE=%~dp0node_modules\electron\dist\electron.exe"
if not exist "%SAKHI_EXE%" goto missing
if not exist "%~dp0dist\widget.html" goto build
if not exist "%~dp0server\dist\index.js" goto build

:launch
start "" /d "%~dp0." "%SAKHI_EXE%" "." --open-island %*
if errorlevel 1 goto failed
exit /b 0

:build
pushd "%~dp0"
call npm run build
set "SAKHI_BUILD_EXIT=%errorlevel%"
popd
if "%SAKHI_BUILD_EXIT%"=="0" goto launch
echo Sakhi could not build its desktop files. See the error above.
pause
exit /b 1

:missing
echo Sakhi's Electron runtime is missing. Run npm install from this folder.
pause
exit /b 1

:failed
echo Windows could not start Sakhi.
pause
exit /b 1
