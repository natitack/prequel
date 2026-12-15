#!/usr/bin/env bash
# The sign-ins a person still owes this container, each with the command that does it. Every check
# reads local files or the environment only, so it is safe on every shell start.
# --if-missing prints nothing when every sign-in is done.

set -uo pipefail

lines=()
missing=0
item() {
  if eval "$2" >/dev/null 2>&1; then
    lines+=("  [x] $1")
  else
    lines+=("  [ ] $1  ->  $3")
    missing=$((missing + 1))
  fi
}

item "GitHub CLI" 'gh auth token' 'gh auth login'
item "Cloudflare" '[ -n "${CLOUDFLARE_API_TOKEN:-}" ] || [ -n "$(find "${XDG_CONFIG_HOME:-$HOME/.config}/.wrangler/config" -type f -size +0 2>/dev/null)" ]' \
  'pnpm run cf:login (also gives the agents a model through AI Gateway)'
# A route ai-env.sh picked (a key, or the Cloudflare AI Gateway) serves both agents.
item "Claude Code" '[ -n "${PREQUEL_AI_ROUTE:-}" ] || [ -s "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/.credentials.json" ]' \
  'pnpm run ai:gateway, or claude (then /login), or ANTHROPIC_API_KEY on the host'
item "OpenCode" '[ -n "${PREQUEL_AI_ROUTE:-}" ] || [ -s "${XDG_DATA_HOME:-$HOME/.local/share}/opencode/auth.json" ]' \
  'pnpm run ai:gateway, or opencode auth login, or OPENROUTER_API_KEY on the host'

if [ "${1:-}" = "--if-missing" ] && [ "$missing" -eq 0 ]; then
  exit 0
fi

echo "prequel dev container: sign-ins (bash .devcontainer/auth-status.sh)"
printf '%s\n' "${lines[@]}"
echo "  Claude Code or OpenCode is enough; you need not sign in to both."
exit 0
