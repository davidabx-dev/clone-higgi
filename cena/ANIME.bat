@echo off
title CENA - Anime de luta
cd /d "%~dp0" || exit /b 1
python -B app.py --anime
pause
