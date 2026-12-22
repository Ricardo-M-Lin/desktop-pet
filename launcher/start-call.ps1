#requires -Version 5.1
<#
  源码版视频通话窗口专用启动器（最小包装）

  用法（PowerShell）：
    powershell -NoProfile -ExecutionPolicy Bypass -File launcher\start-call.ps1

  默认参数：
    --call
    --use-fake-device-for-media-stream
    --remote-debugging-port=9333

  所有 Electron/Chromium 参数由 start-pet.ps1 放在项目路径之前。
  日志仍写入仓库根目录：
    startup.log
    startup-electron-stdout.log
    startup-electron-stderr.log
#>
[CmdletBinding()]
param(
  [string]$AppRoot = '',
  [int]$RemoteDebugPort = 9333,
  [switch]$NoFakeCamera,
  [switch]$NoDialog,
  [string[]]$ExtraArgs = @()
)

$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path -Parent $PSCommandPath
$launcher = Join-Path $scriptDir 'start-pet.ps1'
if (-not (Test-Path -LiteralPath $launcher)) {
  throw "start-pet.ps1 not found: $launcher"
}

if ($AppRoot) {
  $root = [IO.Path]::GetFullPath($AppRoot)
} else {
  $root = [IO.Path]::GetFullPath((Join-Path $scriptDir '..'))
}
$root = $root.TrimEnd('\')
if ($root -match '^[A-Za-z]:$') { $root = $root + '\' }

if ($RemoteDebugPort -lt 1 -or $RemoteDebugPort -gt 65535) {
  throw "RemoteDebugPort out of range: $RemoteDebugPort"
}

$callArgs = @('--call', ('--remote-debugging-port=' + $RemoteDebugPort))
if (-not $NoFakeCamera) {
  $callArgs += '--use-fake-device-for-media-stream'
}
if ($ExtraArgs.Count -gt 0) {
  $callArgs += $ExtraArgs
}

& $launcher -Mode Repo -AppRoot $root -ExtraArgs $callArgs -NoDialog:$NoDialog
exit $LASTEXITCODE
