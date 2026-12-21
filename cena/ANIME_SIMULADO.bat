@echo off
title CENA - Anime - SIMULADO
cd /d "%~dp0"
python -B app.py --simulado --anime --porta 8799
pause
