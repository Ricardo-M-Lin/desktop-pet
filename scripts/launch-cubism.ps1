param(
  [string]$PsdPath = (Join-Path $PSScriptRoot '..\.live2d\reconstructed\eri_call_bust_standard.psd')
)

$ErrorActionPreference = 'Stop'
$editorRoot = 'C:\Program Files\Live2D Cubism 5.3'
$editorBat = Join-Path $editorRoot 'CubismEditor5.bat'
if (-not (Test-Path -LiteralPath $editorBat)) {
  throw "Cubism Editor 5.3 was not found at $editorRoot"
}
if (-not (Test-Path -LiteralPath $PsdPath)) {
  throw "PSD file was not found at $PsdPath"
}

# Cubism derives its settings path from Windows profile APIs. Keep this profile
# in TEMP so the editor can write logs and preferences without touching the
# restricted AppData tree.
$profileRoot = Join-Path $env:TEMP 'eri-cubism-profile'
$profileRoaming = Join-Path $profileRoot 'Roaming'
$profileLocal = Join-Path $profileRoot 'Local'
$profilePrefs = Join-Path $profileRoot 'JavaPrefs'
New-Item -ItemType Directory -Force $profileRoaming, $profileLocal, $profilePrefs | Out-Null

# The editor launcher is a batch file. Copy the PSD to an ASCII-only temp path
# so cmd.exe does not reinterpret a non-ASCII project path under its code page.
$tempPsd = Join-Path $env:TEMP 'eri_call_standard.psd'
Copy-Item -LiteralPath $PsdPath -Destination $tempPsd -Force

$env:APPDATA = $profileRoaming
$env:LOCALAPPDATA = $profileLocal
$env:USERPROFILE = $profileRoot
$env:JAVA_TOOL_OPTIONS = "-Djava.util.prefs.userRoot=$profilePrefs -Duser.home=$profileRoot"

Push-Location $editorRoot
try {
  & cmd.exe /d /c call $editorBat $tempPsd
  if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
  }
} finally {
  Pop-Location
}
