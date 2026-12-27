@echo off
chcp 65001 >nul
title CrypTelescope - RSA 大整数分解与密码学机理观测台
cd /d "%~dp0"
echo ============================================================
echo   CrypTelescope · RSA 大整数分解与密码学机理观测台
echo   正在启动本地零依赖 Python 计算引擎与离线前端...
echo ============================================================
python backend\server.py --port 8765
pause
