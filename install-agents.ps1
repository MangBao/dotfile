<#
.SYNOPSIS
  Machine-wide agent policy for Claude Code, Cursor and Antigravity:
  shared guard hook, team rules and team skills. Safe to re-run.
  Called by install.ps1; can also run on its own.
#>
$ErrorActionPreference = 'Stop'

$Repo      = $PSScriptRoot
$Utf8      = New-Object System.Text.UTF8Encoding($false)
$GuardDir  = Join-Path $HOME '.agent-guard'
$Stamp     = Get-Date -Format 'yyyyMMdd-HHmmss'
$BackupDir = Join-Path $GuardDir "backup-$Stamp"
$Manual    = New-Object System.Collections.Generic.List[string]

function Step([string]$Msg) { Write-Host "`n== $Msg" -ForegroundColor Cyan }
function Convert-FromTokens([string]$Text) {
    return $Text.Replace('{{HOME_JSON}}', $HOME.Replace('\', '\\')).Replace('{{HOME_FWD}}', $HOME.Replace('\', '/')).Replace('{{HOME}}', $HOME)
}
function Backup-File([string]$Path) {
    if (Test-Path $Path) {
        New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
        $name = ($Path.Substring($HOME.Length).TrimStart('\', '/')) -replace '[\\/:]', '_'
        Copy-Item $Path (Join-Path $BackupDir $name) -Force
    }
}
function Install-Text([string]$Src, [string]$Dst) {
    New-Item -ItemType Directory -Force -Path (Split-Path $Dst -Parent) | Out-Null
    $text = Convert-FromTokens ([IO.File]::ReadAllText($Src))
    if ((Test-Path $Dst) -and ([IO.File]::ReadAllText($Dst) -eq $text)) { Write-Host "  unchanged $Dst"; return }
    Backup-File $Dst
    [IO.File]::WriteAllText($Dst, $text, $Utf8)
    Write-Host "  wrote $Dst"
}
function Install-HookFile([string]$Src, [string]$Dst, [string]$Tool) {
    if ((Test-Path $Dst) -and -not ([IO.File]::ReadAllText($Dst) -match 'agent-guard')) {
        $Manual.Add("$Tool : $Dst had other hooks; it was replaced (old copy in $BackupDir). Merge them back if needed.")
    }
    Install-Text $Src $Dst
}

# ---------------------------------------------------------------- guard
Step 'Guard script'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    $Manual.Add('node not found: hooks need Node.js on PATH (winget install OpenJS.NodeJS.LTS)')
}
foreach ($f in 'guard.mjs', 'agentignore.mjs', 'policy.json') {
    Install-Text (Join-Path $Repo "agents\guard\$f") (Join-Path $GuardDir $f)
}

# ---------------------------------------------------------------- rules
Step 'Team rules'
# claude/CLAUDE.md is the single source; install.ps1 already copies it to ~/.claude/CLAUDE.md
Install-Text (Join-Path $Repo 'claude\CLAUDE.md') (Join-Path $HOME '.gemini\GEMINI.md')
$Manual.Add('Cursor: global User Rules are not file-based. Paste claude/CLAUDE.md into Cursor Settings > Rules > User Rules (projects get them via AGENTS.md).')

# ---------------------------------------------------------------- skills
Step 'Team skills'
$skillTargets = @(
    (Join-Path $HOME '.claude\skills'),              # Claude Code
    (Join-Path $HOME '.agents\skills'),              # Cursor (and other Agent Skills tools)
    (Join-Path $HOME '.gemini\config\skills'),       # Antigravity app / CLI
    (Join-Path $HOME '.gemini\antigravity\skills')   # Antigravity IDE
)
Get-ChildItem (Join-Path $Repo 'agents\skills') -Directory | ForEach-Object {
    $skill = $_
    foreach ($t in $skillTargets) {
        Get-ChildItem $skill.FullName -File -Recurse | ForEach-Object {
            $rel = $_.FullName.Substring($skill.FullName.Length).TrimStart('\', '/')
            Install-Text $_.FullName (Join-Path (Join-Path $t $skill.Name) $rel)
        }
    }
}

# ---------------------------------------------------------------- hooks
Step 'Hooks (Cursor, Antigravity)'
Install-HookFile (Join-Path $Repo 'agents\hooks\cursor.hooks.json') (Join-Path $HOME '.cursor\hooks.json') 'Cursor'
Install-HookFile (Join-Path $Repo 'agents\hooks\antigravity.hooks.json') (Join-Path $HOME '.gemini\config\hooks.json') 'Antigravity'
$Manual.Add('Antigravity: Settings > enable Strict mode, and add the deny list from agents/README.md (hooks may not fire in the IDE).')

# ---------------------------------------------------------------- self-test
Step 'Self-test'
if (Get-Command node -ErrorAction SilentlyContinue) {
    $guard = Join-Path $GuardDir 'guard.mjs'
    # PS 5.1 turns native stderr into errors under 'Stop'; relax it for this call
    $ErrorActionPreference = 'Continue'
    $out = '{"tool_name":"Bash","tool_input":{"command":"cat .env"}}' | node $guard claude 2>&1
    $ErrorActionPreference = 'Stop'
    if ($LASTEXITCODE -eq 2) { Write-Host '  guard blocks "cat .env": OK' -ForegroundColor Green }
    else { $Manual.Add("guard self-test failed (exit $LASTEXITCODE): $out") }
}

Step 'Agents done'
if (Test-Path $BackupDir) { Write-Host "Previous files backed up to $BackupDir" }
Write-Host 'Restart Cursor and Antigravity so they reload hooks, rules and skills.'
if ($Manual.Count -gt 0) {
    Write-Host "`nAgents - needs manual follow-up:" -ForegroundColor Yellow
    $Manual | ForEach-Object { Write-Host "  - $_" -ForegroundColor Yellow }
}
