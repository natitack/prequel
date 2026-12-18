#!/usr/bin/env bash
# What Zed's agent panel starts for a Claude Code or OpenCode thread, inside the dev container
# (docs/zed.md): it takes the model route every shell takes (ai-env.sh), so a thread needs no
# environment of its own, then becomes the agent's ACP server. Usage: agent-acp.sh claude|opencode
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# An empty key reads as set, so it is unset, as bash-env.sh does for a shell.
for name in ANTHROPIC_API_KEY OPENROUTER_API_KEY; do
  [ -n "${!name:-}" ] || unset "$name"
done
# shellcheck source=ai-env.sh
. "$here/ai-env.sh"

case "${1:-}" in
  claude)
    prequel_ai_apply claude
    exec "$here/../../node_modules/.bin/claude-agent-acp"
    ;;
  opencode)
    prequel_ai_apply opencode
    exec opencode acp
    ;;
  *)
    echo "usage: agent-acp.sh claude|opencode" >&2
    exit 2
    ;;
esac
