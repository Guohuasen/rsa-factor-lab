@echo off
chcp 65001 >nul
title CrypTelescope - RSA 大整数分解实验平台
cd /d "%~dp0"
echo ============================================================
echo   CrypTelescope · RSA 大整数分解实验平台
echo   正在启动 CrypTelescope 本地服务，请稍候...
echo ============================================================
python backend\server.py --port 8765
pause
