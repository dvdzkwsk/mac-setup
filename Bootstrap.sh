#!/bin/bash
# Gets a new Mac to the point where `mac` can run, then applies everything.
#   ./Bootstrap.sh [profile]
# Safe to re-run. Works with the bash 3.2 that macOS ships.
set -euo pipefail
cd "$(dirname "$0")"

load_brew() {
  local brew
  for brew in /opt/homebrew/bin/brew /usr/local/bin/brew; do
    if [ -x "$brew" ]; then
      eval "$("$brew" shellenv)"
      return
    fi
  done
  return 1
}

if ! load_brew; then
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
  load_brew
fi
command -v bun >/dev/null || brew install bun

if [ $# -gt 0 ]; then
  bun apps/mac/src/Main.ts profile "$1"
fi
bun apps/mac/src/Main.ts apply
