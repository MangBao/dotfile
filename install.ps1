<#
.SYNOPSIS
  Set up a Windows machine for Claude Code: apps, Python via uv, graphify,
  Claude Code and PowerShell profile, then the shared part (install.mjs:
  Claude Code config, plugins, agent policy). Safe to re-run.
  macOS / Linux: use install.sh instead.
.PARAMETER SkipApps     Skip winget installs.
.PARAMETER SkipPlugins  Skip Claude Code marketplace/plugin installs.
.PARAMETER SkipProfile  Do not touch the PowerShell profile.
.PARAMETER SkipAgents   Skip the cross-IDE rules and skills (install-agents.mjs).
.PARAMETER SkipMcp      Skip the shared MCP servers (install-mcp.mjs).
.PARAMETER Policy       off (default), light: only block rm -rf, git reset --hard, DROP / TRUNCATE,
                        full: every guard rule, permissions, guard plugins, security rules.
.PARAMETER WithPolicy   Same as -Policy full.
#>
param([switch]$SkipApps, [switch]$SkipPlugins, [switch]$SkipProfile, [switch]$SkipAgents, [switch]$SkipMcp, [switch]$WithPolicy,
      [ValidateSet('off', 'light', 'full')][string]$Policy = 'off')
$ErrorActionPreference = 'Stop'

$Repo      = $PSScriptRoot
$SrcPs     = Join-Path $Repo 'powershell'
$ClaudeDir = Join-Path $HOME '.claude'
$Utf8      = New-Object System.Text.UTF8Encoding($false)
$Stamp     = Get-Date -Format 'yyyyMMdd-HHmmss'
$BackupDir = Join-Path $ClaudeDir "backup-$Stamp"
$Manual    = New-Object System.Collections.Generic.List[string]

function Step([string]$Msg) { Write-Host "`n== $Msg" -ForegroundColor Cyan }
function Has([string]$Cmd) { [bool](Get-Command $Cmd -ErrorAction SilentlyContinue) }
function Update-SessionPath {
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
                [Environment]::GetEnvironmentVariable('Path', 'User')
}
# Git Bash location differs per machine (machine vs user scope, custom dir)
function Find-GitBin {
    $cands = @()
    $git = Get-Command git -ErrorAction SilentlyContinue
    if ($git) { $cands += Join-Path (Split-Path (Split-Path $git.Source -Parent) -Parent) 'bin' }
    $cands += (Join-Path $env:ProgramFiles 'Git\bin'), (Join-Path $env:LOCALAPPDATA 'Programs\Git\bin')
    foreach ($c in $cands) { if (Test-Path (Join-Path $c 'bash.exe')) { return $c } }
    return (Join-Path $env:ProgramFiles 'Git\bin')
}
$GitBin = Find-GitBin
function Convert-FromTokens([string]$Text) {
    $Text = $Text.Replace('{{GIT_BASH_JSON}}', (Join-Path $GitBin 'bash.exe').Replace('\', '\\'))
    return $Text.Replace('{{HOME_JSON}}', $HOME.Replace('\', '\\')).Replace('{{HOME_FWD}}', $HOME.Replace('\', '/')).Replace('{{HOME}}', $HOME)
}
function Backup-File([string]$Path) {
    if (Test-Path $Path) {
        New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
        Copy-Item $Path (Join-Path $BackupDir (Split-Path $Path -Leaf)) -Force
    }
}
function Install-Config([string]$Src, [string]$Dst) {
    New-Item -ItemType Directory -Force -Path (Split-Path $Dst -Parent) | Out-Null
    $text = Convert-FromTokens ([IO.File]::ReadAllText($Src))
    if ((Test-Path $Dst) -and ([IO.File]::ReadAllText($Dst) -eq $text)) {
        Write-Host "  unchanged $Dst"; return
    }
    Backup-File $Dst
    # Windows PowerShell 5.1 needs a BOM to read non-ASCII .ps1 files correctly
    $enc = if ($Dst -like '*.ps1') { New-Object System.Text.UTF8Encoding($true) } else { $Utf8 }
    [IO.File]::WriteAllText($Dst, $text, $enc)
    Write-Host "  wrote $Dst"
}
function Install-WingetPackage([string]$Id, [string[]]$Extra = @()) {
    winget list --id $Id -e --accept-source-agreements *> $null
    if ($LASTEXITCODE -eq 0) { Write-Host "  $Id already installed"; return }
    Write-Host "  installing $Id"
    winget install --id $Id -e --silent --accept-package-agreements --accept-source-agreements @Extra
    if ($LASTEXITCODE -ne 0) { $Manual.Add("winget install failed for $Id (exit $LASTEXITCODE)") }
}

# ---------------------------------------------------------------- apps
if (-not $SkipApps) {
    Step 'Apps (winget)'
    if (-not (Has 'winget')) { throw 'winget not found. Install "App Installer" from the Microsoft Store first.' }

    # Git must be a machine-wide install so that Git\bin\bash.exe and sh.exe exist
    if (Test-Path "$GitBin\bash.exe") { Write-Host '  Git Bash already present' }
    else { Install-WingetPackage 'Git.Git' @('--scope', 'machine') }

    Install-WingetPackage 'astral-sh.uv'
    Install-WingetPackage 'OpenJS.NodeJS.LTS'
    Install-WingetPackage 'Gitleaks.Gitleaks'
    Install-WingetPackage 'GitHub.cli'
    Install-WingetPackage 'Gyan.FFmpeg'
    Install-WingetPackage 'JanDeDobbeleer.OhMyPosh'
    Update-SessionPath
}

# ---------------------------------------------------------------- PATH
Step 'PATH'
$GitBin = Find-GitBin   # re-detect: Git may have just been installed
if (-not (Test-Path "$GitBin\bash.exe")) {
    $Manual.Add("Git Bash not found at $GitBin\bash.exe. Reinstall Git (machine scope, Git Bash component).")
} else {
    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    if (($userPath -split ';') -notcontains $GitBin) {
        [Environment]::SetEnvironmentVariable('Path', ($userPath.TrimEnd(';') + ';' + $GitBin), 'User')
        Write-Host "  added $GitBin to user PATH"
    } else { Write-Host "  $GitBin already on user PATH" }
}
Update-SessionPath

# ---------------------------------------------------------------- Python + graphify
Step 'Python 3.12 + graphify (uv)'
if (-not (Has 'uv')) {
    $Manual.Add('uv not found; open a new terminal and re-run install.ps1')
} else {
    uv python install 3.12
    uv python update-shell
    Update-SessionPath
    $tools = (uv tool list 2>$null) -join "`n"
    if ($tools -match '(?m)^graphifyy ') { Write-Host '  graphifyy already installed' }
    else { uv tool install --python 3.12 'graphifyy[mcp,pdf,sql]' }
}

# ---------------------------------------------------------------- Claude Code
Step 'Claude Code'
if (Has 'claude') { Write-Host '  claude already installed' }
else {
    Invoke-RestMethod https://claude.ai/install.ps1 | Invoke-Expression
    Update-SessionPath
    $localBin = Join-Path $HOME '.local\bin'
    if ((Test-Path $localBin) -and (($env:Path -split ';') -notcontains $localBin)) { $env:Path += ";$localBin" }
}

# ---------------------------------------------------------------- PowerShell profile
if (-not $SkipProfile) {
    Step 'PowerShell profile'
    $profileSrc = Join-Path $SrcPs 'profile.ps1'
    if (Test-Path $profileSrc) {
        $themeRef = Join-Path $SrcPs 'theme-path.txt'
        if (Test-Path $themeRef) {
            $themeDst = Convert-FromTokens ([IO.File]::ReadAllText($themeRef)).Trim()
            $themeSrc = Join-Path $SrcPs (Split-Path $themeDst -Leaf)
            if (Test-Path $themeSrc) {
                New-Item -ItemType Directory -Force -Path (Split-Path $themeDst -Parent) | Out-Null
                Copy-Item $themeSrc $themeDst -Force
                Write-Host "  theme -> $themeDst"
            }
        }
        Install-Config $profileSrc $PROFILE
    } else { Write-Host '  no exported profile in repo; skipped' }
}

# ---------------------------------------------------------------- shared part (any OS)
# Claude Code config, plugins, agent policy
if (-not (Has 'node')) {
    $Manual.Add('node not found; open a new terminal and run: node install.mjs')
} else {
    $nodeArgs = @()
    if ($SkipPlugins) { $nodeArgs += '--skip-plugins' }
    if ($SkipAgents)  { $nodeArgs += '--skip-agents' }
    if ($SkipMcp)     { $nodeArgs += '--skip-mcp' }
    if ($WithPolicy)  { $Policy = 'full' }
    $nodeArgs += '--policy', $Policy
    node (Join-Path $Repo 'install.mjs') @nodeArgs
    if ($LASTEXITCODE -ne 0) { $Manual.Add("install.mjs failed (exit $LASTEXITCODE)") }
}

# ---------------------------------------------------------------- summary
if (Test-Path $BackupDir) { Write-Host "Previous profile backed up to $BackupDir" }
if ($Manual.Count -gt 0) {
    Write-Host "`nWindows setup - needs manual follow-up:" -ForegroundColor Yellow
    $Manual | ForEach-Object { Write-Host "  - $_" -ForegroundColor Yellow }
}
