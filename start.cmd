@echo off
setlocal
echo.
echo Ys IV: The Dawn of Ys - English patcher
echo.
echo   1) English translation only (keep Japanese voices)
echo   2) English translation + English dub
echo.
choice /c 12 /n /m "Choose [1/2]: "
if errorlevel 2 (set "MODE=dub") else (set "MODE=text")
set "PAGE=%~dp0index.html"
set "PAGE=%PAGE:\=/%"
start "" "file:///%PAGE%#%MODE%"
endlocal
