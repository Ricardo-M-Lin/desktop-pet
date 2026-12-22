#requires -Version 5.1
<#
  绘梨衣桌宠稳定启动器

  设计目标：
  1. 正常双击不要求管理员；只有 ACL 缺失且修复失败时才触发 UAC。
  2. 不依赖 npx / npx.ps1，直接使用 electron.exe 或便携目录里的 绘梨衣桌宠.exe。
  3. 启动前清理本应用的旧实例（包括旧 USB 版本），避免“新版本没启动”的错觉。
  4. 全过程写 startup.log；失败弹出 MessageBox 并保留日志。
  5. 启动后确认桌宠窗口/对话窗口真的出现，而不是只看进程还活着。

  退出码：
    0 成功 / 已派发提权
    2 应用进程启动后退出
    3 进程存活但未检测到窗口
    4 ACL 修复失败
    5 UAC 被取消
    6 找不到可执行文件或启动器
#>
[CmdletBinding()]
param(
  [ValidateSet('Desktop', 'Repo', 'Demo')]
  [string]$Mode = 'Desktop',
  [string]$AppRoot = '',
  [string[]]$ExtraArgs = @(),
  [switch]$ForceElevate,
  [switch]$RepairAcl,
  [switch]$Elevated,
  [switch]$NoStart,
  [switch]$NoDialog,
  [switch]$StopOnly
)

$ErrorActionPreference = 'Stop'
$script:LauncherVersion = '1.0.0'
$script:ScriptPath = $PSCommandPath
$script:LogPath = $null
$script:LogIsTemp = $false
$script:AsciiLinkError = ''

function Test-IsAdmin {
  try {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  } catch {
    return $false
  }
}

function Show-Failure {
  param([string]$Message)
  if ($NoDialog) { Write-Host $Message; return }
  try {
    Add-Type -AssemblyName System.Windows.Forms -ErrorAction Stop
    [System.Windows.Forms.MessageBox]::Show(
      $Message,
      '绘梨衣桌宠启动失败',
      [System.Windows.Forms.MessageBoxButtons]::OK,
      [System.Windows.Forms.MessageBoxIcon]::Error
    ) | Out-Null
  } catch {
    Write-Host $Message
  }
}

function Resolve-AppRoot {
  if ($AppRoot) {
    $candidate = [IO.Path]::GetFullPath($AppRoot)
  } else {
    $scriptDir = Split-Path -Parent $script:ScriptPath
    $candidate = [IO.Path]::GetFullPath((Join-Path $scriptDir '..'))
  }
  $candidate = $candidate.TrimEnd('\')
  if ($candidate -match '^[A-Za-z]:$') { $candidate = $candidate + '\' }
  return $candidate
}

function Initialize-Log {
  param([string]$Root)
  $candidate = Join-Path $Root 'startup.log'
  try {
    if (Test-Path -LiteralPath $candidate) {
      $size = (Get-Item -LiteralPath $candidate).Length
      if ($size -gt 2MB) {
        Move-Item -LiteralPath $candidate -Destination (Join-Path $Root 'startup.1.log') -Force
      }
    }
    Add-Content -LiteralPath $candidate -Value '' -Encoding UTF8 -ErrorAction Stop
    $script:LogPath = $candidate
    $script:LogIsTemp = $false
  } catch {
    $script:LogPath = Join-Path $env:TEMP 'eri-pet-startup.log'
    $script:LogIsTemp = $true
  }
}

function Write-Log {
  param([string]$Message, [string]$Level = 'INFO')
  $line = '[{0}] [{1}] {2}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Level, $Message
  try {
    Add-Content -LiteralPath $script:LogPath -Value $line -Encoding UTF8 -ErrorAction Stop
  } catch {}
  try { Write-Host $line } catch {}
}

function Test-CaseDuplicateEnvKeys {
  $names = @([Environment]::GetEnvironmentVariables().Keys)
  $groups = @($names | Group-Object { $_.ToLowerInvariant() } | Where-Object { $_.Count -gt 1 })
  return ($groups.Count -gt 0)
}

function Get-AppExecutable {
  param([string]$Root)
  $dev = Join-Path $Root 'node_modules\electron\dist\electron.exe'
  $portable = Join-Path $Root '绘梨衣桌宠.exe'
  $plain = Join-Path $Root 'electron.exe'

  if (Test-Path -LiteralPath $dev) {
    return [pscustomobject]@{
      Exe = $dev
      Args = @('--no-sandbox', '--chat', ('"' + $Root + '"'))
      Kind = 'dev-electron'
    }
  }
  if (Test-Path -LiteralPath $portable) {
    return [pscustomobject]@{
      Exe = $portable
      Args = @('--no-sandbox', '--chat')
      Kind = 'portable-exe'
    }
  }
  if (Test-Path -LiteralPath $plain) {
    return [pscustomobject]@{
      Exe = $plain
      Args = @('--no-sandbox', '--chat')
      Kind = 'electron-exe'
    }
  }
  return $null
}

function Start-RedirectedApp {
  param(
    [string]$Exe,
    [string[]]$Arguments,
    [string]$WorkingDirectory,
    [string]$StdoutPath,
    [string]$StderrPath
  )
  $header = '[{0}] launcher: {1} {2}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Exe, ($Arguments -join ' ')
  foreach ($file in @($StdoutPath, $StderrPath)) {
    try { Set-Content -LiteralPath $file -Value $header -Encoding UTF8 -ErrorAction Stop } catch {}
  }
  # Use a temporary ASCII .cmd file. Passing a quoted command line straight
  # through Start-Process is unreliable here; the batch file owns file handles,
  # so the launcher can exit while Electron keeps running.
  $cmdPath = Join-Path $env:TEMP ('eri-call-' + [guid]::NewGuid().ToString('N') + '.cmd')
  $lines = @(
    '@echo off',
    'set ELECTRON_RUN_AS_NODE=',
    ('"{0}" {1} >> "{2}" 2>> "{3}"' -f $Exe, ($Arguments -join ' '), $StdoutPath, $StderrPath)
  )
  try {
    [IO.File]::WriteAllText($cmdPath, (($lines -join "`r`n") + "`r`n"), [Text.Encoding]::ASCII)
  } catch {
    throw ('failed to write temporary cmd file: ' + $_.Exception.Message)
  }
  return Start-Process -FilePath "$env:ComSpec" -ArgumentList @('/d','/s','/c',('"'+$cmdPath+'"')) `
    -WorkingDirectory $WorkingDirectory -PassThru -WindowStyle Hidden
}

function Get-ChildElectronProcessId {
  param([int]$ParentId)
  for ($i = 0; $i -lt 20; $i++) {
    try {
      $child = Get-CimInstance Win32_Process -Filter "ParentProcessId=$ParentId" -ErrorAction Stop |
        Where-Object { $_.Name -eq 'electron.exe' -or $_.Name -eq '绘梨衣桌宠.exe' } |
        Select-Object -First 1
      if ($child) { return [int]$child.ProcessId }
    } catch {}
    Start-Sleep -Milliseconds 200
  }
  return $ParentId
}

function Test-AsciiLinkContent {
  param([string]$Link, [string]$Root)
  $linkExe = Join-Path $Link 'node_modules\electron\dist\electron.exe'
  if (-not (Test-Path -LiteralPath $linkExe -PathType Leaf)) {
    $script:AsciiLinkError = 'junction electron.exe not accessible: ' + $linkExe
    Write-Log $script:AsciiLinkError 'WARN'
    return $false
  }
  if (-not (Test-Path -LiteralPath (Join-Path $Link 'src') -PathType Container)) {
    $script:AsciiLinkError = 'junction src directory not accessible: ' + (Join-Path $Link 'src')
    Write-Log $script:AsciiLinkError 'WARN'
    return $false
  }
  foreach ($relative in @('package.json', 'src\chat\call.html', 'electron\main.cjs')) {
    $linked = Join-Path $Link $relative
    $source = Join-Path $Root $relative
    if (-not (Test-Path -LiteralPath $linked -PathType Leaf) -or -not (Test-Path -LiteralPath $source -PathType Leaf)) {
      $script:AsciiLinkError = 'junction content missing: ' + $relative
      Write-Log $script:AsciiLinkError 'WARN'
      return $false
    }
    try {
      $linkedHash = (Get-FileHash -LiteralPath $linked -Algorithm SHA256).Hash
      $sourceHash = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash
    } catch {
      $script:AsciiLinkError = 'junction file hash failed: ' + $relative + ': ' + $_.Exception.Message
      Write-Log $script:AsciiLinkError 'WARN'
      return $false
    }
    if ($linkedHash -ne $sourceHash) {
      $script:AsciiLinkError = 'junction target content mismatch: ' + $relative
      Write-Log $script:AsciiLinkError 'WARN'
      return $false
    }
  }
  return $true
}

function Remove-AsciiLinkOnly {
  param([string]$Link, [string]$Root)
  try {
    $item = Get-Item -LiteralPath $Link -Force
    $isReparse = (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)
    if (-not $isReparse) {
      $script:AsciiLinkError = 'existing path is not a junction/reparse point; refusing to delete: ' + $Link
      Write-Log $script:AsciiLinkError 'ERROR'
      return $false
    }
    # rmdir removes the junction/reparse point itself, never the target tree.
    $out = cmd.exe /d /c ('rmdir "' + $Link + '"') 2>&1
    Write-Log ('ASCII junction remove: ' + (@($out) -join ' '))
    Start-Sleep -Milliseconds 300
    if (Test-Path -LiteralPath $Link) {
      $script:AsciiLinkError = 'junction still exists after rmdir: ' + $Link
      Write-Log $script:AsciiLinkError 'ERROR'
      return $false
    }
    if (-not (Test-Path -LiteralPath $Root -PathType Container)) {
      $script:AsciiLinkError = 'target repository disappeared after junction removal: ' + $Root
      Write-Log $script:AsciiLinkError 'ERROR'
      return $false
    }
    Write-Log ('ASCII junction removed; target intact: ' + $Root)
    return $true
  } catch {
    $script:AsciiLinkError = 'failed to remove junction: ' + $_.Exception.Message
    Write-Log $script:AsciiLinkError 'ERROR'
    return $false
  }
}

function Get-AsciiCallRoot {
  param([string]$Root)
  $script:AsciiLinkError = ''
  $link = Join-Path $env:LOCALAPPDATA 'EriPetCallRoot'

  if (Test-Path -LiteralPath $link) {
    try {
      $item = Get-Item -LiteralPath $link -Force
      $isReparse = (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)
      $dirOut = cmd.exe /d /c ('dir /AL "' + (Split-Path -Parent $link) + '"') 2>&1
      $dirLine = @($dirOut | Where-Object { $_ -match [regex]::Escape((Split-Path -Leaf $link)) }) -join ' '
      if ($dirLine) { Write-Log ('ASCII junction dir: ' + $dirLine.Trim()) }
      if (-not $isReparse) {
        $script:AsciiLinkError = 'existing path exists but is not a reparse point: ' + $link
        Write-Log $script:AsciiLinkError 'ERROR'
        return $null
      }
      # Do not trust .LinkType/.Target here: some Windows PowerShell 5.1
      # hosts return empty values for a valid junction. Validate by actually
      # reading the linked executable and matching repository files.
      if (Test-AsciiLinkContent -Link $link -Root $Root) {
        Write-Log ('ASCII junction content OK: ' + $link)
        return $link
      }
      Write-Log ('ASCII junction content mismatch; removing link only (target untouched): ' + $link) 'WARN'
      if (-not (Remove-AsciiLinkOnly -Link $link -Root $Root)) { return $null }
    } catch {
      $script:AsciiLinkError = 'failed to inspect existing junction: ' + $_.Exception.Message
      Write-Log $script:AsciiLinkError 'ERROR'
      return $null
    }
  }

  try {
    $out = cmd.exe /d /c ('mklink /J "' + $link + '" "' + $Root + '"') 2>&1
    Write-Log ('ASCII junction create: ' + (@($out) -join ' '))
    Start-Sleep -Milliseconds 300
    if (-not (Test-Path -LiteralPath $link)) {
      $script:AsciiLinkError = 'junction was not created: ' + $link + ' output=' + (@($out) -join ' ')
      Write-Log $script:AsciiLinkError 'ERROR'
      return $null
    }
    if (-not (Test-AsciiLinkContent -Link $link -Root $Root)) {
      $script:AsciiLinkError = 'junction created but content validation failed: ' + $link
      Write-Log $script:AsciiLinkError 'ERROR'
      return $null
    }
    Write-Log ('ASCII junction content OK: ' + $link)
    return $link
  } catch {
    $script:AsciiLinkError = 'failed to create junction: ' + $_.Exception.Message
    Write-Log $script:AsciiLinkError 'ERROR'
    return $null
  }
}

function Get-AclChain {
  param([string]$Root)
  $list = New-Object System.Collections.Generic.List[string]
  $devDist = Join-Path $Root 'node_modules\electron\dist'
  $devElectron = Join-Path $Root 'node_modules\electron'
  $nodeModules = Join-Path $Root 'node_modules'
  if (Test-Path -LiteralPath $devDist) { $list.Add($devDist) }
  if (Test-Path -LiteralPath $devElectron) { $list.Add($devElectron) }
  if (Test-Path -LiteralPath $nodeModules) { $list.Add($nodeModules) }
  $appResources = Join-Path $Root 'resources\app'
  if (Test-Path -LiteralPath $appResources) { $list.Add($appResources) }
  $current = $Root
  $userProfile = $env:USERPROFILE
  for ($i = 0; $i -lt 6 -and $current; $i++) {
    if ($current -match '^[A-Za-z]:\\?$') { break }
    if ($userProfile -and ($current.TrimEnd('\') -ieq $userProfile.TrimEnd('\'))) {
      Write-Log ('ACL chain stops at user profile: ' + $current)
      break
    }
    if (Test-Path -LiteralPath $current) { $list.Add($current) }
    $parent = Split-Path -Parent $current
    if (-not $parent -or $parent -eq $current) { break }
    $current = $parent.TrimEnd('\')
  }
  return @($list | Select-Object -Unique)
}

function Test-AppContainerAce {
  param([string]$Path)
  try {
    $acl = Get-Acl -LiteralPath $Path -ErrorAction Stop
    $hits = @($acl.Access | Where-Object {
      $_.AccessControlType -eq 'Allow' -and
      ($_.IdentityReference.Value -eq 'S-1-15-2-1' -or $_.IdentityReference.Value -match 'ALL APPLICATION PACKAGES') -and
      ($_.FileSystemRights.ToString() -match 'Read|Execute|FullControl')
    })
    return ($hits.Count -gt 0)
  } catch {
    return $false
  }
}

function Invoke-IcaclsGrant {
  param([string]$Path, [string]$Rights)
  $outFile = Join-Path $env:TEMP ('eri-icacls-out-' + [guid]::NewGuid().ToString('N') + '.log')
  $errFile = Join-Path $env:TEMP ('eri-icacls-err-' + [guid]::NewGuid().ToString('N') + '.log')
  try {
    $argument = '"{0}" /grant "*S-1-15-2-1:{1}"' -f $Path, $Rights
    $process = Start-Process -FilePath "$env:SystemRoot\System32\icacls.exe" `
      -ArgumentList $argument -PassThru -WindowStyle Hidden `
      -RedirectStandardOutput $outFile -RedirectStandardError $errFile
    if (-not $process.WaitForExit(15000)) {
      try { $process.Kill() } catch {}
      return [pscustomobject]@{ Ok = $false; Output = 'icacls timed out after 15s'; ExitCode = -1 }
    }
    $stdout = ''
    $stderr = ''
    if (Test-Path -LiteralPath $outFile) { $stdout = [string](Get-Content -LiteralPath $outFile -Raw -ErrorAction SilentlyContinue) }
    if (Test-Path -LiteralPath $errFile) { $stderr = [string](Get-Content -LiteralPath $errFile -Raw -ErrorAction SilentlyContinue) }
    $output = ($stdout + ' ' + $stderr).Trim()
    return [pscustomobject]@{ Ok = ($process.ExitCode -eq 0); Output = $output; ExitCode = $process.ExitCode }
  } catch {
    return [pscustomobject]@{ Ok = $false; Output = $_.Exception.Message; ExitCode = -1 }
  } finally {
    foreach ($file in @($outFile, $errFile)) {
      try { if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force } } catch {}
    }
  }
}

function Repair-AclChain {
  param([string]$Root)
  $failures = New-Object System.Collections.Generic.List[string]
  $paths = Get-AclChain -Root $Root
  Write-Log ('ACL chain: ' + ($paths -join ' | '))

  foreach ($path in $paths) {
    if (Test-AppContainerAce -Path $path) {
      Write-Log ('ACL OK  ' + $path)
      continue
    }

    $drive = [IO.Path]::GetPathRoot($path)
    $fileSystem = ''
    try {
      $volume = Get-Volume -DriveLetter $drive.Substring(0, 1) -ErrorAction Stop
      $fileSystem = [string]$volume.FileSystem
    } catch {}
    if ($fileSystem -and $fileSystem -notin @('NTFS', 'ReFS')) {
      Write-Log ('ACL skipped (file system ' + $fileSystem + '): ' + $path) 'WARN'
      continue
    }

    $isAppContainerDir = ($path -eq $Root) -or ($path -like '*\resources\app') -or ($path -like '*\node_modules\electron') -or ($path -like '*\node_modules\electron\dist')
    $rights = if ($isAppContainerDir) { '(OI)(CI)(RX)' } else { '(RX)' }
    Write-Log ('ACL add ' + $rights + ' -> ' + $path)

    $result = Invoke-IcaclsGrant -Path $path -Rights $rights
    if (-not $result.Ok) {
      $failures.Add($path)
      Write-Log ('ACL failed: ' + $result.Output) 'ERROR'
    } elseif (-not (Test-AppContainerAce -Path $path)) {
      $failures.Add($path)
      Write-Log 'ACL grant reported success but ACE is still missing' 'ERROR'
    } else {
      Write-Log ('ACL fixed ' + $path)
    }
  }
  return @($failures)
}

function Get-AppProcesses {
  param([string]$Root)
  $found = @()
  $linkRoot = Join-Path $env:LOCALAPPDATA 'EriPetCallRoot'
  foreach ($process in @(Get-Process -ErrorAction SilentlyContinue)) {
    $name = ''
    try { $name = [string]$process.ProcessName } catch { continue }
    if ($name -ne '绘梨衣桌宠' -and $name -ne 'electron') { continue }

    $processPath = ''
    try { if ($process.Path) { $processPath = [string]$process.Path } } catch {}
    $title = ''
    try { $title = [string]$process.MainWindowTitle } catch {}

    $isApp = $false
    if ($name -eq '绘梨衣桌宠') {
      $isApp = $true
    } elseif ($processPath -and $processPath.StartsWith($Root, [StringComparison]::OrdinalIgnoreCase)) {
      $isApp = $true
    } elseif ($processPath -and $linkRoot -and $processPath.StartsWith($linkRoot, [StringComparison]::OrdinalIgnoreCase)) {
      # Dev Electron runs from the ASCII junction; the main process often has
      # an empty MainWindowTitle, so path identity is required here.
      $isApp = $true
    } elseif ($title -match '绘梨衣|桌宠|视频通话') {
      $isApp = $true
    }

    if ($isApp) {
      $found += [pscustomobject]@{
        Id = $process.Id
        Name = $name
        Path = $processPath
        Title = $title
      }
    }
  }
  return $found
}

function Stop-StaleInstances {
  param([string]$Root)
  $stale = @(Get-AppProcesses -Root $Root)
  if ($stale.Count -eq 0) {
    Write-Log 'multi-instance: no existing app process'
    return $true
  }

  Write-Log ('multi-instance: found ' + $stale.Count + ' existing process(es)')
  foreach ($item in $stale) {
    Write-Log ('stopping pid=' + $item.Id + ' name=' + $item.Name + ' title=' + $item.Title + ' path=' + $item.Path)
    try {
      & taskkill.exe /PID $item.Id /T /F 2>&1 | Out-Null
    } catch {
      try { Stop-Process -Id $item.Id -Force -ErrorAction Stop } catch {}
    }
  }

  Start-Sleep -Seconds 2
  $remaining = @(Get-AppProcesses -Root $Root)
  if ($remaining.Count -gt 0) {
    Write-Log ('multi-instance: still running: ' + (($remaining | ForEach-Object { $_.Id }) -join ', ')) 'ERROR'
    return $false
  }
  Write-Log 'multi-instance: old instance(s) stopped'
  return $true
}

function Invoke-ElevatedLauncher {
  param([string]$Reason)
  $arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -Mode {1} -AppRoot "{2}" -Elevated -RepairAcl' -f $script:ScriptPath, $Mode, $script:AppRoot
  if ($StopOnly) { $arguments = $arguments + ' -StopOnly' }
  if ($ExtraArgs.Count -gt 0) {
    $quoted = ($ExtraArgs | ForEach-Object { '"' + ($_ -replace '"', '\"') + '"' }) -join ' '
    $arguments = $arguments + ' -ExtraArgs ' + $quoted
  }

  Write-Log ('UAC: requesting elevation (' + $Reason + ')')
  try {
    $process = Start-Process -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" `
      -ArgumentList $arguments -Verb RunAs -PassThru -ErrorAction Stop
    Write-Log ('UAC: elevation dispatched, elevated launcher pid=' + $process.Id)
    return $true
  } catch {
    Write-Log ('UAC: elevation canceled or failed: ' + $_.Exception.Message) 'ERROR'
    Show-Failure ("启动需要管理员权限来修复 Electron 沙箱目录权限，但 UAC 被取消。" + "`r`n`r`n日志：" + $script:LogPath)
    return $false
  }
}

function Initialize-WindowEnumerator {
  if ('EriPet.WindowList' -as [type]) { return }
  Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

namespace EriPet
{
    public static class WindowList
    {
        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        public static List<string> Titles(uint processId)
        {
            List<string> titles = new List<string>();
            EnumWindows(delegate(IntPtr hWnd, IntPtr lParam)
            {
                uint pid;
                GetWindowThreadProcessId(hWnd, out pid);
                if (pid == processId && IsWindowVisible(hWnd))
                {
                    StringBuilder sb = new StringBuilder(512);
                    GetWindowText(hWnd, sb, sb.Capacity);
                    if (sb.Length > 0)
                    {
                        titles.Add(sb.ToString());
                    }
                }
                return true;
            }, IntPtr.Zero);
            return titles;
        }
    }
}
"@ -ErrorAction Stop
}

function Get-WindowTitlesForProcess {
  param([int]$ProcessId)
  try {
    return @([EriPet.WindowList]::Titles([uint32]$ProcessId))
  } catch {
    return @()
  }
}

function Get-AllAppWindowTitles {
  param([string]$ExePath)
  $titles = @()
  foreach ($candidate in @(Get-Process -ErrorAction SilentlyContinue)) {
    try {
      if ($candidate.Path -eq $ExePath) {
        $titles += @(Get-WindowTitlesForProcess -ProcessId $candidate.Id)
      }
    } catch {}
  }
  return @($titles | Where-Object { $_ } | Select-Object -Unique)
}

function Wait-AppWindow {
  param([int]$ProcessId, [string]$ExePath, [int]$TimeoutSeconds = 18, [switch]$RequireCall)
  Initialize-WindowEnumerator
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  $lastTitles = @()
  $petTitle = ''
  $chatTitle = ''
  $callTitle = ''

  while ((Get-Date) -lt $deadline) {
    if (-not (Get-Process -Id $ProcessId -ErrorAction SilentlyContinue)) {
      return [pscustomobject]@{ Alive = $false; Window = $false; PetTitle = ''; ChatTitle = ''; CallTitle = ''; Titles = @() }
    }

    $titles = @(Get-AllAppWindowTitles -ExePath $ExePath)
    if ($titles.Count -gt 0) { $lastTitles = $titles }

    foreach ($title in $titles) {
      if ($title -match '绘梨衣.*对话') {
        $chatTitle = $title
      } elseif ($title -match '视频通话') {
        $callTitle = $title
      } elseif ($title -match '桌宠') {
        $petTitle = $title
      }
    }

    $hasRequiredWindow = $petTitle -and $chatTitle -and ((-not $RequireCall) -or $callTitle)
    if ($hasRequiredWindow) {
      return [pscustomobject]@{
        Alive = $true
        Window = $true
        PetTitle = $petTitle
        ChatTitle = $chatTitle
        CallTitle = $callTitle
        Titles = $titles
      }
    }

    Start-Sleep -Milliseconds 500
  }

  $alive = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
  return [pscustomobject]@{
    Alive = [bool]$alive
    Window = $false
    PetTitle = $petTitle
    ChatTitle = $chatTitle
    CallTitle = $callTitle
    Titles = $lastTitles
  }
}

# ---------------------------------------------------------------------------
# main
# ---------------------------------------------------------------------------
$mutex = $null
$exitCode = 0

try {
  $script:AppRoot = Resolve-AppRoot
  Initialize-Log -Root $script:AppRoot
  $isAdmin = Test-IsAdmin

  Write-Log ('=== 绘梨衣桌宠启动器 v' + $script:LauncherVersion + ' ===')
  Write-Log ('mode=' + $Mode + ' appRoot=' + $script:AppRoot + ' admin=' + $isAdmin + ' elevatedParam=' + [bool]$Elevated)
  Write-Log ('user=' + [Environment]::UserName + ' ps=' + $PSVersionTable.PSVersion.ToString() + ' os=' + [Environment]::OSVersion.VersionString)
  if ($script:LogIsTemp) {
    Write-Log ('startup.log in app root is not writable; using ' + $script:LogPath) 'WARN'
  }
  Write-Log ('portable.txt=' + (Test-Path -LiteralPath (Join-Path $script:AppRoot 'portable.txt')) + ' demo-mode.txt=' + (Test-Path -LiteralPath (Join-Path $script:AppRoot 'demo-mode.txt')))

  if (-not (Test-Path -LiteralPath $script:AppRoot)) {
    Write-Log ('app root not found: ' + $script:AppRoot) 'ERROR'
    Show-Failure ("找不到应用目录：" + $script:AppRoot + "`r`n`r`n日志：" + $script:LogPath)
    exit 6
  }

  if (-not $Elevated) {
    $mutex = New-Object System.Threading.Mutex($false, 'Local\EriPetLauncher')
    $acquired = $false
    try { $acquired = $mutex.WaitOne(0) } catch {}
    if (-not $acquired) {
      Write-Log 'another launcher instance is already running; exit'
      exit 0
    }
  } else {
    Write-Log 'elevated instance: launcher mutex skipped'
  }

  $executable = Get-AppExecutable -Root $script:AppRoot
  if (-not $executable) {
    Write-Log 'no electron.exe / 绘梨衣桌宠.exe found' 'ERROR'
    Show-Failure ("找不到可执行文件。`r`n请确认目录：" + $script:AppRoot + "`r`n`r`n日志：" + $script:LogPath)
    exit 6
  }
  $baseArgs = @($executable.Args)
  $rootArg = $null
  if ($executable.Kind -eq 'dev-electron' -and $baseArgs.Count -gt 0) {
    $candidate = [string]$baseArgs[$baseArgs.Count - 1]
    if ($candidate.Trim('"') -ieq $script:AppRoot) {
      $rootArg = $candidate
      if ($baseArgs.Count -gt 1) {
        $baseArgs = @($baseArgs | Select-Object -First ($baseArgs.Count - 1))
      } else {
        $baseArgs = @()
      }
    }
  }
  $extraList = @($ExtraArgs | Where-Object { $_ })
  $extraSwitches = @($extraList | Where-Object { ([string]$_).StartsWith('-') })
  $extraOther = @($extraList | Where-Object { -not ([string]$_).StartsWith('-') })
  # Chromium/Electron switches must be before the app path. ExtraArgs used to
  # be appended after the project path, which silently dropped
  # --remote-debugging-port / --use-fake-device-for-media-stream.
  $launchArgs = @($baseArgs) + @($extraSwitches) + @($extraOther)
  if ($rootArg) { $launchArgs += $rootArg }
  $expectCall = @($launchArgs | Where-Object { $_ -eq '--call' }).Count -gt 0
  # 某些终端/IDE 会设置 ELECTRON_RUN_AS_NODE=1；这会让 electron.exe 以 Node 模式运行，
  # 报 "bad option: --no-sandbox" 并立即退出。启动应用前必须清除。
  $electronAsNode = [Environment]::GetEnvironmentVariable('ELECTRON_RUN_AS_NODE', 'Process')
  if ($electronAsNode) {
    Write-Log ('ELECTRON_RUN_AS_NODE was set to "' + $electronAsNode + '"; removing for app launch')
    Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
  }

  Write-Log ('exe=' + $executable.Exe + ' kind=' + $executable.Kind)
  Write-Log ('args=' + ($launchArgs -join ' '))

  # 强制提权模式（管理员脚本）：先检查 ACL，已经完整则仍然按用户要求提权
  if ($ForceElevate -and -not $isAdmin) {
    if (-not (Invoke-ElevatedLauncher -Reason '管理员启动脚本')) { exit 5 }
    exit 0
  }

  $aclFailures = @(Repair-AclChain -Root $script:AppRoot)
  if ($aclFailures.Count -gt 0) {
    if (-not $isAdmin) {
      Write-Log 'ACL repair failed as normal user; requesting UAC'
      if (-not (Invoke-ElevatedLauncher -Reason 'ACL 修复失败')) { exit 5 }
      exit 0
    }
    Write-Log ('ACL repair failed as admin: ' + ($aclFailures -join ', ')) 'ERROR'
    Show-Failure ("无法修复 Electron 沙箱目录权限。`r`n失败路径：" + ($aclFailures -join ', ') + "`r`n`r`n日志：" + $script:LogPath)
    exit 4
  }

  if ($NoStart) {
    Write-Log 'NoStart specified; ACL/multi-instance checks only'
    exit 0
  }

  if (-not (Stop-StaleInstances -Root $script:AppRoot)) {
    if (-not $isAdmin) {
      Write-Log 'could not stop old instance as normal user; requesting UAC'
      if (-not (Invoke-ElevatedLauncher -Reason '结束旧实例失败')) { exit 5 }
      exit 0
    }
    Write-Log 'could not stop old instance even as admin' 'ERROR'
    Show-Failure ("无法结束旧的绘梨衣桌宠进程。`r`n日志：" + $script:LogPath)
    exit 3
  }

  if ($StopOnly) {
    Write-Log 'StopOnly specified; existing instances stopped, no app started'
    exit 0
  }

  $stderrPath = Join-Path $script:AppRoot 'startup-electron-stderr.log'
  $stdoutPath = Join-Path $script:AppRoot 'startup-electron-stdout.log'
  foreach ($file in @($stderrPath, $stdoutPath)) {
    try { if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force } } catch {}
  }

  # cmd.exe cannot reliably redirect to a path containing the Chinese project
  # name under all code pages. For the dev/election build only, use a stable
  # ASCII junction in LocalAppData for the child process and its log paths.
  $launchRoot = $script:AppRoot
  $launchExe = $executable.Exe
  $waitExe = $executable.Exe
  $stdoutLaunch = $stdoutPath
  $stderrLaunch = $stderrPath
  $asciiRoot = $null
  if ($executable.Kind -eq 'dev-electron') {
    $asciiRoot = Get-AsciiCallRoot -Root $script:AppRoot
    if ($asciiRoot) {
      $linkExe = Join-Path $asciiRoot 'node_modules\electron\dist\electron.exe'
      if (Test-Path -LiteralPath $linkExe) {
        $launchRoot = $asciiRoot
        $launchExe = $linkExe
        $waitExe = $linkExe
        $stdoutLaunch = Join-Path $asciiRoot 'startup-electron-stdout.log'
        $stderrLaunch = Join-Path $asciiRoot 'startup-electron-stderr.log'
        $quotedRoot = '"' + $asciiRoot + '"'
        for ($i = $launchArgs.Count - 1; $i -ge 0; $i--) {
          if (([string]$launchArgs[$i]).Trim('"') -ieq $script:AppRoot) {
            $launchArgs[$i] = $quotedRoot
            break
          }
        }
        Write-Log ('ASCII launch root=' + $launchRoot + ' exe=' + $launchExe)
      } else {
        $script:AsciiLinkError = 'junction electron.exe missing after validation: ' + $linkExe
        Write-Log $script:AsciiLinkError 'ERROR'
        if (-not $NoDialog) {
          Show-Failure ("ASCII 启动 junction 的 electron.exe 不可访问。`r`n" + $script:AsciiLinkError + "`r`n`r`n日志：" + $script:LogPath)
        }
        exit 7
      }
    } else {
      $detail = if ($script:AsciiLinkError) { $script:AsciiLinkError } else { 'unknown junction error' }
      Write-Log ('ASCII junction unavailable; refusing Chinese-path direct launch: ' + $detail) 'ERROR'
      if (-not $NoDialog) {
        Show-Failure ("无法创建或验证 ASCII 启动 junction，已停止启动以避免中文路径直启。`r`n" + $detail + "`r`n`r`n日志：" + $script:LogPath)
      }
      exit 7
    }
  }

  $duplicateEnv = Test-CaseDuplicateEnvKeys
  if ($duplicateEnv) {
    Write-Log 'environment has case-duplicate variable names; cmd file redirection keeps stderr capture enabled'
  }

  Write-Log 'starting application'
  if ($asciiRoot) {
    $process = Start-RedirectedApp -Exe $launchExe -Arguments $launchArgs `
      -WorkingDirectory $launchRoot -StdoutPath $stdoutLaunch -StderrPath $stderrLaunch
  } else {
    $header = '[{0}] launcher: {1} {2}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $executable.Exe, ($launchArgs -join ' ')
    foreach ($file in @($stdoutPath, $stderrPath)) {
      try { Set-Content -LiteralPath $file -Value $header -Encoding UTF8 -ErrorAction Stop } catch {}
    }
    $process = Start-Process -FilePath $executable.Exe -ArgumentList $launchArgs `
      -WorkingDirectory $script:AppRoot -PassThru
  }
  $cmdPid = $process.Id
  $appPid = Get-ChildElectronProcessId -ParentId $cmdPid

  Write-Log ('launcher pid=' + $cmdPid + ' app pid=' + $appPid)
  $state = Wait-AppWindow -ProcessId $appPid -ExePath $waitExe -RequireCall:$expectCall

  if (-not $state.Alive) {
    try { $process.WaitForExit(2000) | Out-Null } catch {}
    $exitValue = $null
    try { $exitValue = $process.ExitCode } catch {}
    Write-Log ('app exited early exitCode=' + $exitValue) 'ERROR'
    $tail = ''
    if (Test-Path -LiteralPath $stderrPath) {
      $tail = (Get-Content -LiteralPath $stderrPath -Tail 60) -join "`r`n"
      if ($tail) { Write-Log ('stderr tail:' + "`r`n" + $tail) 'ERROR' }
    }

    if ($tail -match 'Sandboxed processes cannot read|ALL APPLICATION PACKAGES|Access is denied' -and -not $isAdmin) {
      Write-Log 'detected sandbox ACL failure; requesting UAC'
      if (-not (Invoke-ElevatedLauncher -Reason 'Electron 沙箱 ACL')) { exit 5 }
      exit 0
    }

    Show-Failure ("应用启动后立即退出（退出码 " + $exitValue + "）。`r`n`r`n日志：" + $script:LogPath)
    exit 2
  }

  if (-not $state.Window) {
    Write-Log ('app process is alive but required windows are missing. pet=' + $state.PetTitle + ' chat=' + $state.ChatTitle + ' call=' + $state.CallTitle + ' titles=' + (($state.Titles) -join ' | ')) 'ERROR'
    if ($expectCall -and $state.PetTitle -and $state.ChatTitle) {
      Show-Failure ("桌宠和对话窗口已出现，但没有检测到视频通话窗口。`r`n`r`n日志：" + $script:LogPath)
    } elseif ($state.PetTitle) {
      Show-Failure ("桌宠窗口已经出现，但没有检测到对话窗口。`r`n`r`n日志：" + $script:LogPath)
    } else {
      Show-Failure ("应用进程已启动，但没有检测到桌宠/对话窗口。`r`n`r`n日志：" + $script:LogPath)
    }
    exit 3
  }

  Write-Log ('SUCCESS pid=' + $process.Id + ' pet=' + $state.PetTitle + ' chat=' + $state.ChatTitle + ' call=' + $state.CallTitle)
  Write-Log ('visible windows: ' + (($state.Titles) -join ' | '))
  $exitCode = 0
} catch {
  try {
    Write-Log ('unhandled error: ' + $_.Exception.ToString()) 'ERROR'
  } catch {}
  Show-Failure ("启动器异常。`r`n`r`n" + $_.Exception.Message + "`r`n`r`n日志：" + $script:LogPath)
  $exitCode = 1
} finally {
  if ($mutex) {
    try { $mutex.ReleaseMutex() } catch {}
    try { $mutex.Dispose() } catch {}
  }
}

exit $exitCode

