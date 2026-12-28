#!/usr/bin/env bash
# Set up a macOS or Linux machine for Claude Code: apps (Homebrew / apt), Python via uv, graphify,
# Claude Code, then the shared part (install.mjs: Claude Code config, plugins, agent policy).
# Safe to re-run. Windows: use install.ps1 instead.
#   bash install.sh [--skip-apps] [--skip-plugins] [--skip-agents] [--skip-mcp] [--policy=light|full]
#   --policy=light  only block rm -rf, git reset --hard, DROP / TRUNCATE; full (or --with-policy): everything. Default off.
set -euo pipefail

REPO="$(cd "$(dirname "$0")" && pwd)"
skip_apps=0
node_args=()
for a in "$@"; do
  case "$a" in
    --skip-apps) skip_apps=1 ;;
    --skip-plugins | --skip-agents | --skip-mcp | --with-policy | --policy=*) node_args+=("$a") ;;
    *) echo "unknown option: $a" >&2; exit 1 ;;
  esac
done
manual=()
step() { printf '\n\033[36m== %s\033[0m\n' "$1"; }
has() { command -v "$1" >/dev/null 2>&1; }
# uv and the Claude Code installer put their binaries here
export PATH="$HOME/.local/bin:$PATH"

# ---------------------------------------------------------------- apps
if [ "$skip_apps" = 0 ]; then
  step 'Apps'
  if [ "$(uname -s)" = Darwin ]; then
    has brew || { echo 'Homebrew not found. Install it from https://brew.sh first.' >&2; exit 1; }
    for p in git node uv gitleaks gh ffmpeg; do
      if has "$p"; then echo "  $p already installed"
      else brew install "$p" || manual+=("brew install $p failed"); fi
    done
  elif has apt-get; then
    sudo apt-get update -qq
    for p in git curl; do
      has "$p" && echo "  $p already installed" || sudo apt-get install -y -qq "$p" || manual+=("apt-get install $p failed")
    done
    has node && echo '  node already installed' || sudo apt-get install -y -qq nodejs || manual+=('apt-get install nodejs failed')
    has gitleaks && echo '  gitleaks already installed' ||
      sudo apt-get install -y -qq gitleaks || manual+=('gitleaks not in apt: install it from https://github.com/gitleaks/gitleaks/releases')
    has gh && echo '  gh already installed' || sudo apt-get install -y -qq gh || manual+=('gh not in apt: see https://cli.github.com')
    has ffmpeg && echo '  ffmpeg already installed' || sudo apt-get install -y -qq ffmpeg || manual+=('apt-get install ffmpeg failed')
    has uv && echo '  uv already installed' || curl -LsSf https://astral.sh/uv/install.sh | sh || manual+=('uv install failed')
  else
    manual+=('no Homebrew or apt: install git, Node.js 18+, uv and gitleaks with your package manager, then re-run with --skip-apps')
  fi
fi

# ---------------------------------------------------------------- Python + graphify
step 'Python 3.12 + graphify (uv)'
if ! has uv; then
  manual+=('uv not found; open a new terminal and re-run install.sh')
else
  uv python install 3.12 || manual+=('uv python install 3.12 failed')
  uv python update-shell || true
  if uv tool list 2>/dev/null | grep -q '^graphifyy '; then echo '  graphifyy already installed'
  else uv tool install --python 3.12 'graphifyy[mcp,pdf,sql]' || manual+=('uv tool install graphifyy failed'); fi
fi

# ---------------------------------------------------------------- Claude Code
step 'Claude Code'
if has claude; then echo '  claude already installed'
else curl -fsSL https://claude.ai/install.sh | bash || manual+=('Claude Code install failed: see https://claude.ai/install.sh'); fi

# ---------------------------------------------------------------- shared part (any OS)
# Claude Code config, plugins, agent policy
if ! has node; then
  manual+=('node not found; install Node.js 18+, open a new terminal and run: node install.mjs')
elif [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  manual+=("Node.js $(node -v) is too old: install 18+ (e.g. https://github.com/nvm-sh/nvm), then run: node install.mjs")
else
  # ${arr[@]+...}: macOS bash 3.2 treats an empty array as unset under set -u
  node "$REPO/install.mjs" ${node_args[@]+"${node_args[@]}"} || manual+=("install.mjs failed (exit $?)")
fi

# ---------------------------------------------------------------- summary
if [ ${#manual[@]} -gt 0 ]; then
  printf '\n\033[33mSetup - needs manual follow-up:\n'
  for m in "${manual[@]}"; do printf '  - %s\n' "$m"; done
  printf '\033[0m'
fi
