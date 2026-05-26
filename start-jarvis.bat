@echo off
REM ============================================
REM  J.A.R.V.I.S. System Launcher
REM ============================================
TITLE J.A.R.V.I.S. System

echo.
echo  ============================================
echo     J.A.R.V.I.S. System v1.0
echo     Starting all subsystems...
echo  ============================================
echo.

REM Start Agent Worker in a new window
echo [1/2] Starting Agent Worker (Claude Code bridge)...
start "Jarvis Agent Worker" cmd /c "cd /d %~dp0 && node agent-worker.js"

REM Start Next.js dev server
echo [2/2] Starting Next.js HUD interface...
echo.
echo    Open http://localhost:3000 in your browser
echo.
cd /d %~dp0
npx next dev

echo.
echo System shutdown.
pause
