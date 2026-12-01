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

REM Prefer 32-bit PowerShell on 64-bit Windows so built-in Jet OLEDB (.mdb) drivers work automatically
set "PS_EXE=powershell.exe"
if exist "%SystemRoot%\SysWOW64\WindowsPowerShell\v1.0\powershell.exe" (
    set "PS_EXE=%SystemRoot%\SysWOW64\WindowsPowerShell\v1.0\powershell.exe"
)

"%PS_EXE%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0sync-agent.ps1"

pause
