@echo off
setlocal
chcp 65001 >nul
if not exist "%~dp0..\.venv\Scripts\python.exe" (
  echo Voice Foundry is not installed. Run install-voice.cmd first.
  exit /b 2
)
"%~dp0..\.venv\Scripts\python.exe" -I -X utf8 "%~dp0..\scripts\register-antigravity.py" %*
exit /b %errorlevel%
