@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

set "PORT=8000"
set "URL=http://127.0.0.1:%PORT%/"

python --version >nul 2>&1
if %errorlevel%==0 (
  set "PY=python"
) else (
  py -3 --version >nul 2>&1
  if %errorlevel%==0 (
    set "PY=py -3"
  ) else (
    echo 找不到 Python，無法啟動本機測試伺服器。
    echo 請先安裝 Python 3（https://www.python.org/），或改用 VS Code Live Server 開啟。
    pause
    exit /b 1
  )
)

powershell -NoProfile -Command "try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1', %PORT%); $c.Close(); exit 0 } catch { exit 1 }" >nul 2>&1
if %errorlevel%==0 (
  echo 本機伺服器已在 %URL% 執行，正在開啟瀏覽器...
  start "" "%URL%"
  timeout /t 2 >nul
  exit /b 0
)

echo 正在啟動小圈圈分帳本機伺服器：%URL%
echo 測試完成後請直接關閉此視窗即可停止伺服器。
echo.
start "" /b powershell -NoProfile -Command "Start-Sleep -Milliseconds 700; Start-Process '%URL%'"
%PY% -m http.server %PORT% --bind 127.0.0.1
