#!/bin/bash
# Kills this worktree's dev processes and nothing else; the two filters below decide which.

# `-u` and `pipefail`, but not `-e`: most commands here fail by design, and verification must run.
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$(dirname "$SCRIPT_DIR")")"
TOPOLOGY="$REPO_ROOT/config/product-topology.json"

# --keep-slot: skip the dev-slot release. Only dev-start.sh's pre-flight call sets it.
KEEP_SLOT=0
for arg in "$@"; do
  case "$arg" in
    --keep-slot) KEEP_SLOT=1 ;;
    *) echo "dev-kill: unknown argument '$arg'" >&2; exit 2 ;;
  esac
done

if [[ -f "$TOPOLOGY" ]]; then
  mapfile -t DEV_PORTS < <(jq -r '(.ports.workers + .ports.inspectors + .ports.vite)[]' "$TOPOLOGY")
  mapfile -t VITE_PORTS < <(jq -r '.ports.vite[]' "$TOPOLOGY")
else
  echo "WARNING: $TOPOLOGY not found — falling back to a bare port sweep"
  DEV_PORTS=()
  VITE_PORTS=()
fi

# Reserved ports no wrangler.toml declares, minus `boundBy: external`: the design lab must survive.
if [[ -f "$TOPOLOGY" ]]; then
  mapfile -t EXTRA_SHIFT < <(
    jq -r '.ports.reserved[]? | select(.boundBy != "external" and .slotShifted) | .port' "$TOPOLOGY"
  )
  mapfile -t EXTRA_FIXED < <(
    jq -r '.ports.reserved[]? | select(.boundBy != "external" and (.slotShifted | not)) | .port' "$TOPOLOGY"
  )
  mapfile -t EXTERNAL_PORTS < <(
    jq -r '.ports.reserved[]? | select(.boundBy == "external") | [(.port|tostring), .label] | @tsv' "$TOPOLOGY"
  )
else
  EXTRA_SHIFT=()
  EXTRA_FIXED=()
  EXTERNAL_PORTS=()
fi

# Shifts every port into this shell's slot lane; `slotShifted: false` ports stay put.
DEV_PORT_OFFSET="${DEV_PORT_OFFSET:-0}"
if [ "$DEV_PORT_OFFSET" -ne 0 ] 2>/dev/null; then
  shift_all() { local p; for p in "$@"; do echo $((p + DEV_PORT_OFFSET)); done; }
  mapfile -t DEV_PORTS < <(shift_all "${DEV_PORTS[@]}")
  mapfile -t VITE_PORTS < <(shift_all "${VITE_PORTS[@]}")
  [ ${#EXTRA_SHIFT[@]} -gt 0 ] && mapfile -t EXTRA_SHIFT < <(shift_all "${EXTRA_SHIFT[@]}")
fi
EXTRA_PORTS=("${EXTRA_SHIFT[@]}" "${EXTRA_FIXED[@]}")

# Scoped to this worktree: a process is killed only if its cwd and its `comm` both say so.

. "$SCRIPT_DIR/../lib/worktree.sh"
wt_init

echo "Stopping dev processes in $(wt_label "$WT_ROOT")..."

PATTERNS=(
  "workerd"
  "wrangler.*dev"
  "wrangler-dist/cli.js"
  "tsx watch"
  # `tsc.*--watch`, not the literal: package watchers put flags between the two words.
  "tsc.*--watch"
  "concurrently.*WORKER.*VITE"
  "tail.*\.dev-logs"
)
# Vite matches on its port, so an editor that merely names vite cannot match.
for port in "${VITE_PORTS[@]}" "${EXTRA_PORTS[@]}"; do
  PATTERNS+=("node.*vite.*$port")
done

# pids owned by this worktree that are genuinely dev processes.
collect_ours() {
  local pat pid
  for pat in "${PATTERNS[@]}"; do
    while read -r pid; do
      [ -z "$pid" ] && continue
      if [ "$pid" = "$$" ] || [ "$pid" = "$PPID" ]; then continue; fi
      wt_owns_pid "$pid" || continue
      wt_is_dev_comm "$pid" || continue
      printf '%s\n' "$pid"
    done < <(pgrep -f "$pat" 2>/dev/null)
  done | sort -un
}

mapfile -t OURS < <(collect_ours)
if [ ${#OURS[@]} -gt 0 ]; then
  kill "${OURS[@]}" 2>/dev/null
fi

sleep 1

mapfile -t OURS < <(collect_ours)
if [ ${#OURS[@]} -gt 0 ]; then
  kill -9 "${OURS[@]}" 2>/dev/null
fi

# Reclaim ports by pid only, after the same two filters: `fuser -k` would kill a sibling's server.
FOREIGN=()
wt_port_pids
for port in "${DEV_PORTS[@]}" "${EXTRA_PORTS[@]}"; do
  for pid in ${PORT_PIDS[$port]:-}; do
    if wt_owns_pid "$pid" && wt_is_dev_comm "$pid"; then
      kill -9 "$pid" 2>/dev/null
    else
      FOREIGN+=("$port|$pid")
    fi
  done
done

sleep 1

# Clear this worktree's wrangler registry; it is per-worktree, so other worktrees keep theirs.
REGISTRY_DIR="$(node "$SCRIPT_DIR/dev-slot.mjs" registry-path 2>/dev/null || true)"
if [ -n "$REGISTRY_DIR" ] && [ -d "$REGISTRY_DIR" ]; then
  rm -f "$REGISTRY_DIR"/* 2>/dev/null
fi

# Release this worktree's dev slot, except on dev-start.sh's way up: the lease its pre-flight wrote
# must survive for the sticky-slot reuse.
if [ "${KEEP_SLOT:-0}" = "1" ]; then
  echo "  ↳ keeping this worktree's dev slot (a stack is starting)"
else
  node "$SCRIPT_DIR/dev-slot.mjs" release --quiet 2>/dev/null || true
fi

PORT_RE="($(
  IFS='|'
  printf '%s' "${DEV_PORTS[*]}"
))"

# Ports held by another worktree are left running, and said so, since a silent skip reads as free.
if [ ${#FOREIGN[@]} -gt 0 ]; then
  echo ""
  echo "Left running (not this worktree's):"
  for entry in "${FOREIGN[@]}"; do
    port="${entry%%|*}"
    pid="${entry##*|}"
    owner="$(wt_owner_of_path "$(readlink "/proc/$pid/cwd" 2>/dev/null)")"
    if [ -n "$owner" ]; then
      printf '  :%-5s %s pid %s\n' "$port" "$(wt_label "$owner")" "$pid"
    else
      printf '  :%-5s %s pid %s\n' "$port" "not a worktree of this repo —" "$pid"
    fi
  done
  echo ""
  echo "  To stop one, run dev:kill in that worktree — never kill it from here."
fi

if [ ${#EXTERNAL_PORTS[@]} -gt 0 ]; then
  external_listed=0
  while IFS=$'\t' read -r xport xlabel; do
    [ -n "${xport:-}" ] || continue
    if ss -tln 2>/dev/null | grep -qE ":${xport}\b"; then
      if [ "$external_listed" -eq 0 ]; then
        echo ""
        echo "Left running (not part of the dev stack):"
        external_listed=1
      fi
      printf '  :%-5s %s\n' "$xport" "$xlabel"
    fi
  done < <(printf '%s\n' "${EXTERNAL_PORTS[@]}")
fi

if [ ${#DEV_PORTS[@]} -eq 0 ]; then
  echo "This worktree's dev processes stopped."
elif ss -tlnp 2>/dev/null | grep -qE ":$PORT_RE\b"; then
  echo "NOTE: ports still in use (see above if they belong to another worktree):"
  ss -tlnp 2>/dev/null | grep -E ":$PORT_RE\b"
else
  echo "This worktree's dev processes stopped."
fi
