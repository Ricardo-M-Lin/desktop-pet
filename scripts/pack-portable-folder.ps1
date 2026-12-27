#requires -Version 5.1
[CmdletBinding()]
param(
  [string]$Repo = ''
)

$ErrorActionPreference = 'Stop'
$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Definition
if ([String]::IsNullOrWhiteSpace($Repo)) { $Repo = (Resolve-Path (Join-Path $scriptRoot '..')).Path }
$Repo = (Resolve-Path $Repo).Path.TrimEnd('\')
$dist = Join-Path $Repo 'dist'
$stage = Join-Path $dist 'portable-stage-app'
$out = Join-Path $dist 'eri-pet-portable-folder'
$asar = Join-Path $Repo 'node_modules\@electron\asar\bin\asar.js'
$electronDist = Join-Path $Repo 'node_modules\electron\dist'

if (-not (Test-Path -LiteralPath $asar)) { throw "@electron/asar not found: $asar" }
if (-not (Test-Path -LiteralPath $electronDist)) { throw "Electron runtime not found: $electronDist" }

New-Item -ItemType Directory -Force $dist | Out-Null
foreach ($target in @($stage, $out)) {
  $resolved = [IO.Path]::GetFullPath($target)
  $distResolved = [IO.Path]::GetFullPath($dist)
  if (-not $resolved.StartsWith($distResolved + '\', [StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to remove path outside dist: $resolved"
  }
  if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Recurse -Force }
}

New-Item -ItemType Directory -Force $stage | Out-Null
New-Item -ItemType Directory -Force (Join-Path $out 'resources') | Out-Null

Copy-Item (Join-Path $Repo 'electron') $stage -Recurse
Copy-Item (Join-Path $Repo 'src') $stage -Recurse
Copy-Item (Join-Path $Repo 'assets') $stage -Recurse
Copy-Item (Join-Path $Repo 'package.json') $stage

& node $asar pack $stage (Join-Path $out 'resources\app.asar')
if ($LASTEXITCODE -ne 0) { throw "asar pack failed with exit code $LASTEXITCODE" }

Copy-Item (Join-Path $electronDist '*') $out -Recurse -Force
$villa = Join-Path $Repo 'unity-house'
if (Test-Path -LiteralPath (Join-Path $villa 'SakuraVilla.exe')) {
  Copy-Item -LiteralPath $villa -Destination (Join-Path $out 'resources\unity-house') -Recurse
}
$electronExe = Join-Path $out 'electron.exe'
$petExe = Join-Path $out '绘梨衣桌宠.exe'
if (-not (Test-Path -LiteralPath $electronExe)) { throw "Electron executable missing: $electronExe" }
Move-Item -LiteralPath $electronExe -Destination $petExe -Force
Set-Content -LiteralPath (Join-Path $out 'portable.txt') -Value 'portable' -Encoding ASCII
New-Item -ItemType Directory -Force (Join-Path $out 'data') | Out-Null
$launcherLines = @(
  '@echo off',
  'setlocal',
  'set "ELECTRON_RUN_AS_NODE="',
  'cd /d "%~dp0"',
  'for %%F in ("%~dp0*.exe") do start "" "%%~fF" --no-sandbox --chat'
)
Set-Content -LiteralPath (Join-Path $out '启动绘梨衣.cmd') -Value $launcherLines -Encoding ASCII
$readmeLines = @(
  '绘梨衣桌宠便携版',
  '',
  '运行：优先双击“启动绘梨衣.cmd”。',
  '也可以直接双击“绘梨衣桌宠.exe”，但启动脚本会清除终端环境里的',
  'ELECTRON_RUN_AS_NODE，并同时打开桌宠和对话窗口，更稳妥。',
  '',
  '请保持整个文件夹完整。数据和记忆保存在同级 data 目录。',
  '',
  '桌宠、聊天、分层 Live2D、摄像头和视频通话界面已包含。',
  '本机 GPT-SoVITS 语音服务仍需在目标电脑单独准备，并在设置中填写语音服务目录。'
)
Set-Content -LiteralPath (Join-Path $out 'README-便携版.txt') -Value $readmeLines -Encoding UTF8

Remove-Item -LiteralPath $stage -Recurse -Force
Write-Host "PORTABLE_FOLDER=$out"
