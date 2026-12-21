@echo off
setlocal
pushd "%~dp0" || exit /b 1
title FOX - Kling 4.5 Preview - 45 s em 1080p
chcp 65001 >nul
python.exe -I -B -u -X utf8 "%~dp0preparo\fox.py" --fox-uma-vez
set "resultado=%ERRORLEVEL%"
echo.
if exist "%~dp0Fox.mp4" echo O arquivo esta na pasta video, com o nome Fox.mp4.
pause
popd
exit /b %resultado%
