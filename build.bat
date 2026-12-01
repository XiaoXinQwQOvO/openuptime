@echo off
setlocal
cd /d "%~dp0"

echo [1/5] Checking dependencies...
if not exist "node_modules" (
  call pnpm install --frozen-lockfile
  if errorlevel 1 goto :fail
)

echo [2/5] Generating embedded migrations...
node scripts/gen-migrations.mjs
if errorlevel 1 goto :fail

echo [3/5] Building web (@openuptime/web)...
set "DEPLOY_TARGET=node"
call pnpm --filter @openuptime/web build
if errorlevel 1 goto :fail

echo [4/5] Building api (@openuptime/api)...
call pnpm --filter @openuptime/api build:node
if errorlevel 1 goto :fail

echo [5/5] Packaging output to dist\...
if exist "dist" rmdir /s /q "dist"
mkdir "dist"
copy /y "apps\api\dist\server.mjs" "dist\server.mjs" >nul
if errorlevel 1 goto :fail
copy /y "deploy\package.json" "dist\package.json" >nul
if errorlevel 1 goto :fail
xcopy /e /i /y /q "apps\web\dist" "dist\web" >nul
if errorlevel 1 goto :fail

echo.
echo Build succeeded! Output in dist\:
echo   dist\server.mjs
echo   dist\web\
echo   dist\package.json
exit /b 0

:fail
echo.
echo Build failed with exit code %errorlevel%.
exit /b %errorlevel%
