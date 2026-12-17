@echo off
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0CAP-NHAT-GM-SCANNER.ps1"
