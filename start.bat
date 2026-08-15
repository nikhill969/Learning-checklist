@echo off
echo ============================================
echo  Learning Checklist
echo ============================================
echo  Web app   : http://localhost:5173
echo  API server: http://localhost:3001
echo ============================================
echo.
echo Opening a new window to run the app...
echo To stop it, run stop.bat
echo.
start "Learning Checklist" cmd /k "cd /d ""%~dp0"" && npm run dev"
