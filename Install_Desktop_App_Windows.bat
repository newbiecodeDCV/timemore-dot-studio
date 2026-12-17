@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Cai dat Ung dung Desktop - Timemore CoffeeOS

echo ======================================================================
echo   Dang tao Icon Ung dung Desktop "Timemore CoffeeOS" tren Windows...
echo ======================================================================

set "APP_DIR=%~dp0"
set "PYW_FILE=%APP_DIR%CoffeeOS_Desktop.pyw"
set "ICO_FILE=%APP_DIR%app_icon.ico"

:: Tim duong dan pythonw.exe de chay ngam 100% khong hien cua so CMD
set "PYTHONW_CMD="
for /f "delims=" %%i in ('where pythonw 2^>nul') do (
    set "PYTHONW_CMD=%%i"
    goto :found_pyw
)
for /f "delims=" %%i in ('py -3 -c "import sys, pathlib; p = pathlib.Path(sys.executable).with_name('pythonw.exe'); print(p if p.exists() else '')" 2^>nul') do (
    if not "%%i"=="" (
        set "PYTHONW_CMD=%%i"
        goto :found_pyw
    )
)

echo [LOI] Khong tim thay Python 3 (pythonw.exe) tren may!
echo Vui long cai dat Python 3 tai https://www.python.org/downloads/ (tich chon "Add python.exe to PATH").
pause
exit /b 1

:found_pyw
echo Da tim thay: "%PYTHONW_CMD%"

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ws = New-Object -ComObject WScript.Shell; " ^
  "$desk = [Environment]::GetFolderPath('Desktop'); " ^
  "$startMenu = [Environment]::GetFolderPath('Programs'); " ^
  "foreach ($folder in @($desk, $startMenu)) { " ^
  "  $lnk = $ws.CreateShortcut((Join-Path $folder 'Timemore CoffeeOS.lnk')); " ^
  "  $lnk.TargetPath = '%PYTHONW_CMD%'; " ^
  "  $lnk.Arguments = '\"%PYW_FILE%\"'; " ^
  "  $lnk.WorkingDirectory = '%APP_DIR%'; " ^
  "  $lnk.IconLocation = '%ICO_FILE%,0'; " ^
  "  $lnk.Description = 'Timemore Dot - CoffeeOS Barista Journal & Smart Scale'; " ^
  "  $lnk.Save(); " ^
  "}"

echo.
echo [THANH CONG] Da tao bieu tuong "Timemore CoffeeOS" ngay tren man hinh Desktop va Start Menu!
echo Tu bay gio ban chi can nhap dup vao icon "Timemore CoffeeOS" tren Desktop de mo nhu phan mem doc lap!
echo.
pause
