#!/usr/bin/env bash
# Once per container. Every step is optional to the next: a failure is logged and the run goes on,
# because a failing postCreateCommand would also skip postStartCommand.

set -uo pipefail

CONTAINER_STATE="${PREQUEL_CONTAINER_STATE:-$HOME/.local/state/prequel/container}"
mkdir -p "$CONTAINER_STATE" 2>/dev/null || true
if [ -z "${PREQUEL_CONTAINER_LOCKED:-}" ] && command -v flock >/dev/null 2>&1; then
  PREQUEL_CONTAINER_LOCKED=1 exec flock -o "$CONTAINER_STATE/lock" bash "${BASH_SOURCE[0]}" "$@"
fi
if [ -e "$CONTAINER_STATE/created" ] && [ "${1:-}" != "--force" ]; then
  echo "post-create: this container is already provisioned (--force runs it again)"
  exit 0
fi

# An editor may start a hook in another directory.
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 0

say() { printf '%s\n' "$*"; }
warn() { printf '  WARNING: %s\n' "$*"; }
has_script() { jq -e --arg s "$1" '.scripts[$s] != null' package.json >/dev/null 2>&1; }

say "==> corepack: the pnpm that package.json's packageManager pins"
if ! command -v pnpm >/dev/null 2>&1; then
  corepack enable 2>/dev/null || sudo -n corepack enable || warn "corepack enable failed"
fi
pnpm --version || warn "pnpm is not usable — check packageManager in package.json"

# git refuses a checkout another uid owns, as a host mount can report it.
REPO_DIR="$(pwd -P)"
if ! git config --get-all safe.directory 2>/dev/null | grep -qxF "$REPO_DIR"; then
  say "==> trusting $REPO_DIR"
  git config --global --add safe.directory "$REPO_DIR" || warn "could not add safe.directory"
fi

say "==> dependencies (pnpm install)"
if ! pnpm install --frozen-lockfile; then
  warn "the lockfile does not match package.json — installing without --frozen-lockfile"
  pnpm install || warn "pnpm install failed — run it by hand"
fi

if has_script worktree:init; then
  say "==> git hooks and built packages (pnpm run worktree:init)"
  pnpm run worktree:init || warn "worktree:init reported a problem — see above"
fi

# The browser comes from the workspace that depends on @playwright/test, so its version matches.
if [ -z "$(ls -A "$HOME/.cache/ms-playwright" 2>/dev/null)" ]; then
  say "==> the Playwright chromium build"
  pw_dir="$(grep -l '"@playwright/test"' packages/*/package.json 2>/dev/null | head -n 1 | xargs -r dirname)"
  timeout 600 pnpm --dir "${pw_dir:-.}" exec playwright install chromium \
    || warn "playwright install failed — retry with: pnpm --dir ${pw_dir:-.} exec playwright install chromium"
fi

say "==> terminal tools and OpenCode"
bash .devcontainer/setup-terminal-tools.sh || warn "terminal tool setup failed — continuing without it"

if has_script setup; then
  say "==> what is left for you (pnpm run setup)"
  pnpm run --silent setup || warn "setup did not finish — run 'pnpm run setup' to see why"
fi

: >"$CONTAINER_STATE/created" 2>/dev/null || true

exit 0
