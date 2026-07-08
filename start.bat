@echo off
cd /d "%~dp0"

if not exist node_modules (
    echo Installing dependencies...
    call npm install
)

echo Starting CV upload server...
start "" "http://localhost:3000/?name=Bharath&email=bharath.krishnan02@gmail.com"
node server.js

pause
