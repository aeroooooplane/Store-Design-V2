@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if not exist "resources\seed\history.json" (
  echo 请下载并完整解压 Release 中的 Store-Design-V2-Windows.zip。
  goto fail
)
node -e "if(Number(process.versions.node.split('.')[0])<24)process.exit(1)"
if errorlevel 1 (
  echo 请先安装 64 位 Node.js 24。
  goto fail
)
where pnpm.cmd >nul 2>nul
if errorlevel 1 (
  call npx.cmd --yes pnpm@12.10.1 install --frozen-lockfile
) else (
  call pnpm.cmd install --frozen-lockfile
)
if errorlevel 1 goto fail
node tools\bootstrap\start-workbench.mjs --check
if errorlevel 1 goto fail
start "" "%~dp0启动工作台.exe"
exit /b 0
:fail
echo 初始化未完成，检查上面的信息。已存在的项目不会被重新导入。
pause
exit /b 1
