$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$icon = Join-Path $root 'apps/web/public/favicon.ico'
$program = Join-Path $root '启动工作台.exe'
$source = Join-Path $PSScriptRoot 'WorkbenchLauncher.cs'
& $compiler /nologo /target:winexe /optimize+ /codepage:65001 /reference:System.Windows.Forms.dll /reference:System.Drawing.dll "/win32icon:$icon" "/out:$program" $source
if ($LASTEXITCODE -ne 0) {throw '启动程序编译失败，请先退出正在运行的 V2。'}
Write-Output $program
