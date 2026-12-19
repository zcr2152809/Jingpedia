@echo off
setlocal
pushd "%~dp0" || exit /b 1
node --import tsx scripts/jing.ts %*
set "status=%errorlevel%"
popd
exit /b %status%
