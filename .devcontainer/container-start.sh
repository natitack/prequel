#!/usr/bin/env bash
#
# The start command: Zed runs no lifecycle hooks, so this runs post-create.sh and post-start.sh.

set -uo pipefail

SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/$(basename "${BASH_SOURCE[0]}")"
CHECKOUT="$(dirname "$(dirname "$SELF")")"
HOOKS="${CONTAINER_START_HOOKS:-$CHECKOUT/.devcontainer}"
RUN_AS="${CONTAINER_START_USER:-node}"
RUN_HOME="${CONTAINER_START_HOME:-/home/$RUN_AS}"
STATE="${PREQUEL_CONTAINER_STATE:-$RUN_HOME/.local/state/prequel/container}"

if [ "${1:-}" = "--provision" ]; then
  mkdir -p "$STATE" || exit 0
  exec >"$STATE/log" 2>&1 </dev/null
  # What devcontainer.json's containerEnv sets, for an editor that does not apply it.
  export BASH_ENV="${BASH_ENV:-$CHECKOUT/.devcontainer/bash-env.sh}"
  export pnpm_config_store_dir="${pnpm_config_store_dir:-$CHECKOUT/.pnpm-store}"
  export npm_config_store_dir="${npm_config_store_dir:-$CHECKOUT/.pnpm-store}"

  exec 8>"$STATE/lock"
  flock 8
  outcome=ok
  for hook in post-create post-start; do
    printf 'running %s\n' "$hook" >"$STATE/status"
    printf '==> %s.sh (%s)\n' "$hook" "$(date -u +%FT%TZ)"
    PREQUEL_CONTAINER_LOCKED=1 bash "$HOOKS/$hook.sh" 8>&-
    code=$?
    if [ "$code" -ne 0 ]; then
      outcome="failed $hook (exit $code)"
      break
    fi
  done
  # Released first, so a status that is no longer `running` means the lock is free.
  exec 8>&-
  printf '%s\n' "$outcome" >"$STATE/status"
  exit 0
fi

# Zed's server.pid files can outlive the container on a volume, so every one here is stale.
rm -rf "$RUN_HOME/.local/share/zed/server_state" 2>/dev/null || true

as_user() {
  if [ "$(id -u)" = 0 ]; then
    HOME="$RUN_HOME" USER="$RUN_AS" LOGNAME="$RUN_AS" \
      setpriv --reuid "$RUN_AS" --regid "$RUN_AS" --init-groups "$@"
  else
    "$@"
  fi
}

# Its own session, so a signal to this command's group cannot end an install partway.
(as_user setsid bash "$SELF" --provision >/dev/null 2>&1 </dev/null &)

exit 0
