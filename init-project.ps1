<#
.SYNOPSIS
  Add the team agent policy to one repository so it applies to everyone who
  clones it, whatever IDE or agent they use. Safe to re-run: existing files are
  kept, and anything that needs a manual merge is listed at the end.
.PARAMETER Path      Repository root (default: current directory).
.PARAMETER Graphify  Also add the graphify "Codebase navigation" section to AGENTS.md.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File D:\fumirai-dev\dotfiles\init-project.ps1 -Path D:\fumirai-dev\compare-csv\compare-csv-be
#>
param([string]$Path = (Get-Location).Path, [switch]$Graphify)
$ErrorActionPreference = 'Stop'

$Repo   = $PSScriptRoot
$Tpl    = Join-Path $Repo 'templates\project'
$Proj   = (Resolve-Path $Path).Path
$Utf8   = New-Object System.Text.UTF8Encoding($false)
$Manual = New-Object System.Collections.Generic.List[string]

function Step([string]$Msg) { Write-Host "`n== $Msg" -ForegroundColor Cyan }
function Read-Text([string]$P) { if (Test-Path $P) { [IO.File]::ReadAllText($P) } else { '' } }
function Write-Text([string]$P, [string]$Text) {
    New-Item -ItemType Directory -Force -Path (Split-Path $P -Parent) | Out-Null
    # LF everywhere: git hooks run under sh and break on CRLF
    [IO.File]::WriteAllText($P, $Text.Replace("`r`n", "`n"), $Utf8)
    Write-Host "  wrote $P"
}
# Copy a template file unless the project already has its own version.
# $From is the template path when it differs ('.claude' and '.github' are stored as claude-dir, github-dir).
function Add-TemplateFile([string]$Rel, [string]$From = $Rel) {
    $src = Join-Path $Tpl $From
    $dst = Join-Path $Proj $Rel
    if (-not (Test-Path $dst)) { Write-Text $dst ([IO.File]::ReadAllText($src)); return }
    if ((Read-Text $dst) -match 'agent-guard|gitleaks') { Write-Host "  ok $Rel"; return }
    $Manual.Add("$Rel already exists: merge in $src by hand")
}
function Add-Lines([string]$File, [string[]]$Lines) {
    $p = Join-Path $Proj $File
    $have = (Read-Text $p) -split "\r?\n"
    $missing = $Lines | Where-Object { $have -notcontains $_ }
    if (-not $missing) { Write-Host "  ok $File"; return }
    $prefix = if ((Read-Text $p) -and -not ((Read-Text $p) -match "\n$")) { "`n" } else { '' }
    [IO.File]::AppendAllText($p, $prefix + (($missing -join "`n") + "`n"), $Utf8)
    Write-Host "  added to ${File}: $($missing -join ', ')"
}

Write-Host "Project: $Proj"

Step 'Guard (tools/agent-guard)'
foreach ($f in 'guard.mjs', 'agentignore.mjs', 'policy.json', 'guard.test.mjs', 'agentignore.test.mjs') {
    Write-Text (Join-Path $Proj "tools\agent-guard\$f") ([IO.File]::ReadAllText((Join-Path $Repo "agents\guard\$f")))
}

Step 'Hooks per tool'
Add-TemplateFile '.claude\settings.json' 'claude-dir\settings.json'
Add-TemplateFile '.cursor\hooks.json'
Add-TemplateFile '.agents\hooks.json'

Step 'Rules (AGENTS.md is the source, CLAUDE.md imports it)'
$agentsMd = Join-Path $Proj 'AGENTS.md'
if (-not (Test-Path $agentsMd)) {
    $text = [IO.File]::ReadAllText((Join-Path $Repo 'claude\CLAUDE.md')).TrimEnd() + "`n" +
            [IO.File]::ReadAllText((Join-Path $Tpl 'AGENTS.project.md'))
    Write-Text $agentsMd $text
} elseif (-not ((Read-Text $agentsMd) -match 'agent-guard')) {
    $Manual.Add("AGENTS.md exists: add the Secrets section from $(Join-Path $Tpl 'AGENTS.project.md')")
} else { Write-Host '  ok AGENTS.md' }
if ($Graphify -and -not ((Read-Text $agentsMd) -match 'graphify')) {
    [IO.File]::AppendAllText($agentsMd, "`n" + [IO.File]::ReadAllText((Join-Path $Repo 'templates\project-CLAUDE.md')), $Utf8)
    Write-Host '  added graphify section to AGENTS.md'
}
$claudeMd = Join-Path $Proj 'CLAUDE.md'
if (-not ((Read-Text $claudeMd) -match '(?m)^@AGENTS\.md')) {
    $prefix = if (Test-Path $claudeMd) { "`n" } else { '' }
    [IO.File]::AppendAllText($claudeMd, "$prefix@AGENTS.md`n", $Utf8)
    Write-Host '  CLAUDE.md now imports AGENTS.md'
} else { Write-Host '  ok CLAUDE.md' }

Step '.agentignore (-> .cursorignore, .rgignore)'
$agentIgnore = Join-Path $Proj '.agentignore'
if (-not (Test-Path $agentIgnore)) { Add-TemplateFile '.agentignore' }
$header = "# GENERATED from .agentignore by init-project.ps1. Edit .agentignore, then re-run init-project.ps1.`n"
foreach ($native in '.cursorignore', '.rgignore') {
    $dst = Join-Path $Proj $native
    $text = $header + [IO.File]::ReadAllText($agentIgnore)
    if ((Test-Path $dst) -and -not ((Read-Text $dst).StartsWith('# GENERATED from .agentignore'))) {
        $Manual.Add("$native exists and was not generated: merge .agentignore into it by hand")
    } elseif ((Read-Text $dst).Replace("`r`n", "`n") -ne $text.Replace("`r`n", "`n")) { Write-Text $dst $text }
    else { Write-Host "  ok $native" }
}

Step 'Skills (.agents/skills -> .claude/skills)'
$skillsSrc = Join-Path $Proj '.agents\skills'
New-Item -ItemType Directory -Force -Path $skillsSrc | Out-Null
Get-ChildItem $skillsSrc -Directory | ForEach-Object {
    $dst = Join-Path $Proj ".claude\skills\$($_.Name)"
    New-Item -ItemType Directory -Force -Path $dst | Out-Null
    Copy-Item (Join-Path $_.FullName '*') $dst -Recurse -Force
    Write-Host "  synced $($_.Name)"
}

Step 'Git safety net'
Add-TemplateFile '.githooks\pre-commit'
Add-TemplateFile '.github\workflows\secret-scan.yml' 'github-dir\workflows\secret-scan.yml'
Add-Lines '.gitattributes' @('.githooks/* text eol=lf', '*.mjs text eol=lf')
Add-Lines '.gitignore' @('.env', '.env.*', '!.env.example')
if (Test-Path (Join-Path $Proj '.git')) {
    git -C $Proj config core.hooksPath .githooks
    Write-Host '  core.hooksPath = .githooks (this clone)'
}
$pkg = Join-Path $Proj 'package.json'
if ((Test-Path $pkg) -and -not ((Read-Text $pkg) -match 'core\.hooksPath')) {
    $Manual.Add('package.json: add  "prepare": "git config core.hooksPath .githooks"  to scripts so every clone enables the git hook on install')
}

Step 'Self-test'
$ErrorActionPreference = 'Continue'
$out = '{"tool_name":"Read","tool_input":{"file_path":".env"}}' | node (Join-Path $Proj 'tools\agent-guard\guard.mjs') claude 2>&1
$code = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
if ($code -eq 2) { Write-Host '  guard blocks reading .env: OK' -ForegroundColor Green }
else { $Manual.Add("guard self-test failed (exit $code): $out") }

Step 'Done'
Write-Host 'Review with "git status", then commit the new files yourself.'
if ($Manual.Count -gt 0) {
    Write-Host "`nNeeds manual follow-up:" -ForegroundColor Yellow
    $Manual | ForEach-Object { Write-Host "  - $_" -ForegroundColor Yellow }
}
