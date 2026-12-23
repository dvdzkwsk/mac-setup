#!/bin/bash
# Makes this Mac match the repo, whether it is new or already in use.
#   /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/dvdzkwsk/mac-setup/master/Setup.sh)" -- [profile]
#   ./Setup.sh [profile]
# Safe to re-run. Works with the bash 3.2 that macOS ships.
set -euo pipefail

SLUG=dvdzkwsk/mac-setup
CLONE="$HOME/Projects/mac-setup"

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

install_brew() {
  echo "Installing Homebrew, which needs your password."
  sudo -v
  # Remember the password, so that later steps don't ask for it again.
  while kill -0 $$ 2>/dev/null; do
    sudo -n true
    sleep 60
  done >/dev/null 2>&1 &
  # This also installs Apple's command line tools, which include git.
  NONINTERACTIVE=1 /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
}

# The linked .gitconfig sends GitHub traffic over SSH, so `mac sync` needs a key.
# Signing in creates one and uploads it.
sign_in() {
  gh auth status --hostname github.com >/dev/null 2>&1 && return
  if [ -t 0 ]; then
    gh auth login --hostname github.com --git-protocol ssh --web && return
  fi
  echo "Not signed in to GitHub. Run this later: gh auth login" >&2
}

update_clone() {
  if [ -e "$CLONE/.git" ]; then
    git -C "$CLONE" pull --ff-only ||
      echo "Couldn't update $CLONE, so using it as it is." >&2
  elif [ -e "$CLONE" ]; then
    echo "$CLONE exists, but isn't a git repo. Move it, then try again." >&2
    return 1
  elif gh auth status --hostname github.com >/dev/null 2>&1; then
    # Trust GitHub's SSH key the first time instead of stopping to ask.
    GIT_SSH_COMMAND="ssh -o StrictHostKeyChecking=accept-new" \
      gh repo clone "$SLUG" "$CLONE"
  else
    git clone "https://github.com/$SLUG.git" "$CLONE"
  fi
}

# Everything is in a function so that bash reads the whole script before it runs
# any of it, even if the download is cut short or the pull changes this file.
main() {
  local repo
  if ! load_brew; then
    install_brew
    load_brew
  fi
  command -v gh >/dev/null || brew install gh
  command -v bun >/dev/null || brew install bun
  sign_in

  # Empty when this was downloaded rather than run from a clone.
  if [ -n "${BASH_SOURCE[0]:-}" ]; then
    repo="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  else
    update_clone
    repo="$CLONE"
  fi

  if [ $# -gt 0 ]; then
    bun "$repo/apps/mac/src/Main.ts" profile "$1"
  fi
  bun "$repo/apps/mac/src/Main.ts" apply
}

main "$@"
exit
