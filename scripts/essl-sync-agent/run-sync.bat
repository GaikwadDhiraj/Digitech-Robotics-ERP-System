@echo off
title Digitech Robotics - eSSL Biometric Attendance Sync Agent
color 0A
echo ==================================================================
echo       Digitech Robotics ERP - eSSL Biometric Sync Agent
echo ==================================================================
echo.
echo Starting Digitech eSSL Sync Agent using built-in Windows PowerShell...
echo (Keep this window open or minimized to continuously sync punches)
echo.

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0sync-agent.ps1"

pause
