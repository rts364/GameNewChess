@echo off
node "%~dp0Apps\update.mjs"
if errorlevel 1 pause
