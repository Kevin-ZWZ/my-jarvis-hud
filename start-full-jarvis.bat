@echo off
TITLE J.A.R.V.I.S. Full System

echo.
echo  ============================================
echo     J.A.R.V.I.S. Full System v2.0
echo     Starting ALL subsystems...
echo  ============================================
echo.

REM 1. Start Bridge Server (DeepSeek + Edge TTS + Azure ASR)
echo [1/3] Starting Voice Agent Bridge (port 8765)...
start "Jarvis Bridge" cmd /c "cd /d C:\Users\37501\Mark-XXXIX && set DEEPSEEK_API_KEY=sk-d2d9d4d89f424f8b9f7845ddd6bc3aa7 && set AZURE_SPEECH_KEY=YOUR_AZURE_SPEECH_KEY && set AZURE_SPEECH_REGION=eastasia && set ELEVENLABS_API_KEY=YOUR_ELEVENLABS_KEY_HERE && set ELEVENLABS_JARVIS_VOICE_ID=pNInz6obpgDQGcFmaJgB && C:\Users\37501\AppData\Local\Programs\Python\Python314\python.exe voice-agent-server.py"

REM 2. Start Agent Worker (Claude Code)
echo [2/3] Starting Agent Worker...
start "Jarvis Agent Worker" cmd /c "cd /d C:\Users\37501\my-jarvis-hud && node agent-worker.js"

REM 3. Start HUD
echo [3/3] Starting HUD Interface...
echo.
echo    Open http://localhost:3000 in your browser
echo.
cd /d C:\Users\37501\my-jarvis-hud
npx next dev

echo.
echo System shutdown.
pause
