#!/usr/bin/env bash
# Fixed-path entrypoint for Zed's host `agent_servers` config (docs/zed.md): locates the active
# workspace's scripts/dev/agent-acp.sh so one host config works across every prequel-derived repo.
set -euo pipefail

script="scripts/dev/agent-acp.sh"
if top="$(git rev-parse --show-toplevel 2>/dev/null)" && [ -r "$top/$script" ]; then
  exec bash "$top/$script" "$@"
fi
for candidate in /workspaces/*/"$script"; do
  if [ -r "$candidate" ]; then
    exec bash "$candidate" "$@"
  fi
done
echo "prequel-agent-acp: could not locate $script from $PWD or /workspaces/*" >&2
exit 1
