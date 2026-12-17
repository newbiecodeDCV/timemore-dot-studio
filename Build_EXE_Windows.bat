@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Dong goi file .EXE doc lap - Timemore CoffeeOS

echo ======================================================================
echo   Dang dong goi thanh 1 file duy nhat: dist\TimemoreCoffeeOS.exe
echo ======================================================================

python -m pip install --upgrade pyinstaller
if %ERRORLEVEL% NEQ 0 (
    echo [LOI] Khong cai duoc PyInstaller. Hay kiem tra ket noi mang va Python!
    pause
    exit /b 1
)

python -m PyInstaller --noconfirm --clean --onefile --noconsole ^
  --name "TimemoreCoffeeOS" ^
  --icon "app_icon.ico" ^
  --add-data "index.html;." ^
  --add-data "styles.css;." ^
  --add-data "app.js;." ^
  --add-data "manifest.json;." ^
  --add-data "sw.js;." ^
  --add-data "app_icon.ico;." ^
  --add-data "app_icon.png;." ^
  --add-data "enclosure;enclosure" ^
  server.py

echo.
echo ======================================================================
echo [HOAN TAT] File phan mem .EXE da duoc tao tai: dist\TimemoreCoffeeOS.exe
echo (Khi chay file .exe nay, thu muc du lieu SQLite "data\" se tu dong luu ngay canh file .exe!)
echo ======================================================================
pause
