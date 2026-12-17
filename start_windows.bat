@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Timemore Dot - CoffeeOS Local Studio

echo ======================================================================
echo   Dang khoi dong Timemore CoffeeOS Local Studio tren Windows...
echo ======================================================================

where py >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    py -3 -u server.py --open
    goto :end
)

where python >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    python -u server.py --open
    goto :end
)

echo [LOI] May tinh Windows nay chua cai Python 3!
echo Hay tai Python 3 mien phi tai: https://www.python.org/downloads/
echo (Nho tich chon o "Add python.exe to PATH" khi cai dat)

:end
pause
