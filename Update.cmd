@echo off
powershell.exe -NoProfile -File "%~dp0Update.ps1"
if errorlevel 1 echo Update failed. See the message above.
pause
