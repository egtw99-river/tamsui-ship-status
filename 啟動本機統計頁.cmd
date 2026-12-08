@echo off
cd /d "%~dp0"
start "" http://localhost:8771
node serve.cjs
