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

# A harness has a route of its own key, else the shell-wide one; its own `off` leaves its login.
ai_route() {
  local file="${XDG_CONFIG_HOME:-$HOME/.config}/prequel/ai-key.env" env_name
  if [ ! -r "$file" ]; then
    file="${XDG_DATA_HOME:-$HOME/.local/share}/prequel/ai-key.env"
  fi
  env_name="PREQUEL_AI_$(printf '%s' "$1" | tr '[:lower:]' '[:upper:]')"
  if [ -r "$file" ]; then
    grep -qE "^$1:(ANTHROPIC|OPENROUTER)_API_KEY=." "$file" && return 0
    grep -q "^$1:PREQUEL_AI=off" "$file" && return 1
  fi
  [ "${!env_name:-}" = off ] && return 1
  [ -n "${PREQUEL_AI_ROUTE:-}" ]
}

item "GitHub CLI" 'gh auth token' 'gh auth login'
item "Cloudflare" '[ -n "${CLOUDFLARE_API_TOKEN:-}" ] || [ -n "$(find "${XDG_CONFIG_HOME:-$HOME/.config}/.wrangler/config" -type f -size +0 2>/dev/null)" ]' \
  'pnpm run cf:login'
item "Claude Code" 'ai_route claude || [ -s "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/.credentials.json" ]' \
  'pnpm run ai:key, or claude (then /login)'
item "OpenCode" 'ai_route opencode || [ -s "${XDG_DATA_HOME:-$HOME/.local/share}/opencode/auth.json" ]' \
  'pnpm run ai:key, or opencode auth login'

if [ "${1:-}" = "--if-missing" ] && [ "$missing" -eq 0 ]; then
  exit 0
fi

echo "prequel dev container: sign-ins (bash .devcontainer/auth-status.sh)"
printf '%s\n' "${lines[@]}"
echo "  Claude Code or OpenCode is enough; you need not sign in to both."
exit 0
