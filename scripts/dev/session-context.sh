#!/usr/bin/env bash
# SessionStart hook: tells the agent where it is and what is missing, as Claude Code's
# `additionalContext`: main checkout or worktree, provisioning, dev ports, the last session's
# batching, and whether this copy is origin/main's. Advisory only: it writes, installs and kills
# nothing, needs no node_modules or network, and exits 0 on any failure, since a hook that
# provisioned in the background would let the agent edit against a half-built tree.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

emit() {
  # jq builds the JSON, so a quote or newline in a branch name cannot break it.
  jq -cn --arg ctx "$1" \
    '{hookSpecificOutput: {hookEventName: "SessionStart", additionalContext: $ctx}}' 2>/dev/null \
    || true
}

# shellcheck source=scripts/lib/worktree.sh
. "$SCRIPT_DIR/../lib/worktree.sh" 2>/dev/null || exit 0
# Before wt_init, which exits silently when git cannot read the worktree.
if foreign="$(wt_foreign_gitdir 2>/dev/null)"; then
  emit "⚠ This worktree's .git points at ${foreign#*$'\t'}, which does not exist in this runtime: it was created from the other one (the Windows host or the dev container share one .git). Git here cannot read it and calls it prunable, so do not run 'git worktree prune'. Work in it from the runtime that created it, or run 'pnpm run worktree:new <slug>' here."
  exit 0
fi
wt_init 2>/dev/null || exit 0

# SESSION_CONTEXT_FIXTURE_ROOT points provisioning and dev-slot checks at a fixture, for the suite.
FIXTURE_ROOT="${SESSION_CONTEXT_FIXTURE_ROOT:-}"
ROOT="${FIXTURE_ROOT:-$WT_ROOT}"

LINES=()

# How the tree's last provisioning run ended; `running` with no lock holder was killed.
init_dir="${XDG_CACHE_HOME:-$HOME/.cache}/prequel/worktree-init"
read_init_status() {
  init_status="$(head -n 1 "$init_dir/$(wt_name "$1").status" 2>/dev/null || true)"
  case "$init_status" in
    running*)
      init_lock="$init_dir/$(printf '%s' "$1" | md5sum | cut -c1-12).lock"
      if [ ! -e "$init_lock" ] || flock -n "$init_lock" true 2>/dev/null; then
        init_status="failed ${init_status#running } (interrupted)"
      fi
      ;;
  esac
}

container_state="${PREQUEL_CONTAINER_STATE:-$HOME/.local/state/prequel/container}"
container_status="$(head -n 1 "$container_state/status" 2>/dev/null || true)"
case "$container_status" in
  running*)
    if flock -n "$container_state/lock" true 2>/dev/null; then
      container_status="failed ${container_status#running } (interrupted)"
    else
      LINES+=("THE CONTAINER IS STILL PROVISIONING ITSELF (step: ${container_status#running }) — git credentials, the nested Docker daemon and the main checkout's dependencies may not be there yet. Its log is $container_state/log.")
    fi
    ;;
esac
case "$container_status" in
  failed*)
    LINES+=("⚠ This container's own provisioning ${container_status}, so git credentials, the nested Docker daemon or the main checkout's dependencies may be missing. Its log is $container_state/log; run \`bash .devcontainer/post-create.sh --force && bash .devcontainer/post-start.sh\` to repair it.")
    ;;
esac

if [ "$WT_ROOT" = "$WT_MAIN" ] && [ -z "$FIXTURE_ROOT" ]; then
  n=$(( ${#WT_ROOTS[@]} - 1 ))
  LINES+=("⚠ You are in the MAIN CHECKOUT ($(wt_label "$WT_MAIN")), which is shared: $n agent worktree(s) exist alongside it, and its branch/HEAD can change under you mid-session.")
  # Names the script, not a harness command: most harnesses have none, or misplace worktrees.
  read_init_status "$WT_MAIN"
  case "$init_status" in
    failed*)
      LINES+=("⚠ The last provisioning run of the main checkout ${init_status}. Run \`pnpm run worktree:init\` in it to see why and repair it.")
      ;;
  esac
  LINES+=("Run \`pnpm run worktree:new <slug>\` before your first edit — not your harness's own worktree command. It creates and provisions one under $(wt_worktree_root)/ and prints the path. Use the main checkout only for review and integration.")
  # How far HEAD is behind the origin/main ref on disk (no network), since every inlined guide
  # is read from this tree; silent at zero.
  behind=$(git -C "$WT_ROOT" rev-list --count HEAD..refs/remotes/origin/main 2>/dev/null || true)
  case "$behind" in
    '' | 0 | *[!0-9]*) ;;
    *)
      LINES+=("⚠ It is also $behind commit(s) BEHIND origin/main as last fetched — so CLAUDE.md, AGENTS.md and every README inlined into this session are that stale, and their measured numbers may already have been superseded. Read anything you intend to act on from a fresh worktree.")
      ;;
  esac
else
  LINES+=("Worktree '$WT_NAME' on $(git -C "$WT_ROOT" rev-parse --abbrev-ref HEAD 2>/dev/null || echo '?').")
  # `.husky/_` is listed because without it commits run no checks.
  missing=()
  [ -d "$ROOT/node_modules" ] || missing+=("node_modules")
  [ -d "$ROOT/packages/shared/dist" ] || missing+=("packages/shared/dist")
  [ -x "$ROOT/.husky/_/pre-commit" ] || missing+=("git hooks")
  read_init_status "$ROOT"
  case "$init_status" in
    running*)
      LINES+=("PROVISIONING IN PROGRESS (step: ${init_status#running }) — this worktree is still being installed in the background. Run \`pnpm run worktree:init\` before anything else: it waits for that run, then says whether the tree is usable. Do not run \`pnpm install\` beside it.")
      missing=()
      ;;
    failed*)
      LINES+=("⚠ The last provisioning run here ${init_status}. Run \`pnpm run worktree:init\` to see why and repair it; its log, when a hook started it, is $init_dir/$(wt_name "$ROOT").log.")
      ;;
  esac
  if [ ${#missing[@]} -gt 0 ]; then
    LINES+=("NOT PROVISIONED — missing: $(printf '%s, ' "${missing[@]}" | sed 's/, $//'). Run \`pnpm run worktree:init\` before editing or committing.")
  fi
  # A separate line from `missing`: a shared relative core.hooksPath can resolve into a sibling.
  hp="$(git -C "$ROOT" rev-parse --git-path hooks/pre-commit 2>/dev/null || true)"
  case "$hp" in
    "") ;;
    /*) ;;
    *) [ -z "$FIXTURE_ROOT" ] && hp="$ROOT/$hp" ;;
  esac
  hookdir="$([ -n "$hp" ] && cd "$(dirname "$hp")" 2>/dev/null && pwd -P || true)"
  if [ -n "$hookdir" ] && [ "$hookdir" != "$ROOT/.husky/_" ]; then
    LINES+=("⚠ git hooks here resolve to $hookdir, not $ROOT/.husky/_ — commits and pushes would run another checkout's hook scripts against these files. Run \`pnpm run worktree:init\` to pin them to this worktree.")
  fi
  # A branch switch leaves dist/ at the old build, which every worker reads.
  if [ ${#missing[@]} -eq 0 ]; then
    stale="$(timeout 3s node "$SCRIPT_DIR/dist-freshness.mjs" "$ROOT" 2>/dev/null || true)"
    [ -n "$stale" ] && LINES+=("$stale")
  fi
fi

# 5. Whether this copy is origin/main's, by blob identity: two read-only git calls, never run.
self_rel="scripts/dev/session-context.sh"
if [ -r "$WT_ROOT/$self_rel" ]; then
  self_main="$(git -C "$WT_ROOT" rev-parse --quiet --verify "refs/remotes/origin/main:$self_rel" 2>/dev/null || true)"
  self_here="$(git -C "$WT_ROOT" hash-object -- "$WT_ROOT/$self_rel" 2>/dev/null || true)"
  if [ -n "$self_main" ] && [ -n "$self_here" ] && [ "$self_here" != "$self_main" ]; then
    LINES+=("⚠ The copy of $self_rel that just ran is not the one on origin/main as last fetched, so any check added to this hook upstream did not run here — its silence is not evidence. Expected while you are editing it; otherwise this checkout is behind, and so is every warning above.")
  fi
fi

# Who holds the dev ports, on every slot's lane, not only the base ports.
holder=""
if [ -f "$ROOT/config/product-topology.json" ]; then
  read -r max_slots slot_stride < <(
    node --input-type=module -e \
      'import {MAX_SLOTS, SLOT_STRIDE} from "'"$ROOT"'/scripts/lib/dev-ports.mjs"; console.log(MAX_SLOTS, SLOT_STRIDE);' \
      2>/dev/null || echo "3 1000"
  )
  if [ -n "${SESSION_CONTEXT_FAKE_DEV_PORTS+set}" ]; then
    declare -gA PORT_PIDS=()
    while read -r port pid; do
      [ -z "$port" ] || [ -z "$pid" ] && continue
      case " ${PORT_PIDS[$port]:-} " in
        *" $pid "*) ;;
        *) PORT_PIDS[$port]="${PORT_PIDS[$port]:-}${PORT_PIDS[$port]:+ }$pid" ;;
      esac
    done < <(
      printf '%s\n' "$SESSION_CONTEXT_FAKE_DEV_PORTS" | awk '
        {
          addr = $4
          sub(/.*:/, "", addr)
          if (addr !~ /^[0-9]+$/) next
          n = split($0, parts, "pid=")
          for (i = 2; i <= n; i++) {
            p = parts[i]
            sub(/[^0-9].*/, "", p)
            if (p != "") print addr, p
          }
        }
      ' || true
    )
  else
    wt_port_pids 2>/dev/null || true
  fi
  while read -r p; do
    [ -z "$p" ] && continue
    for pid in ${PORT_PIDS[$p]:-}; do
      owner="$(wt_owner_of_path "$(readlink "/proc/$pid/cwd" 2>/dev/null)")"
      if [ -n "$owner" ]; then holder="$(wt_label "$owner")"; break 2; fi
    done
  done < <(
    jq -r --argjson slots "$max_slots" --argjson stride "$slot_stride" \
      '(.ports.workers + .ports.vite)[]? as $base | range($slots) | $base + (. * $stride)' \
      "$ROOT/config/product-topology.json" 2>/dev/null
  )
fi
if [ -n "$holder" ]; then
  if [ "$holder" = "$(wt_label "$WT_ROOT")" ]; then
    LINES+=("Dev stack running here.")
  else
    LINES+=("Dev ports held by $holder — \`pnpm run dev\` takes another free slot, or refuses when none is left. \`pnpm test\` is unaffected.")
  fi
fi

# Orphaned lint-staged backups from the last 7 days on the shared stash stack; silent at zero.
stash_since=$(($(date +%s) - 7 * 86400))
stash_new=$(git -C "$WT_ROOT" log -g --format='%ct %gs' refs/stash 2>/dev/null |
  awk -v since="$stash_since" '$1 >= since && /lint-staged automatic backup/ { n++ } END { print n + 0 }')
if [ "${stash_new:-0}" -gt 0 ] 2>/dev/null; then
  LINES+=("⚠ $stash_new lint-staged backup stash(es) from the last 7 days sit on the stash stack every worktree shares — a killed pre-commit left them. Check each against its worktree before dropping (\`git stash list\`).")
fi

# The last completed session's cost, within a 128 MiB budget and a timeout, so it cannot cost
# the hook the warnings above; a transcript over budget is named.
TRANSCRIPT_MAX_BYTES=134217728
if [ -f "$WT_ROOT/scripts/reports/session-report.mjs" ]; then
  sr_args=(--json --limit 1 --stale-secs 120 --max-bytes "$TRANSCRIPT_MAX_BYTES")
  sr_args+=(--project "$(printf '%s' "$WT_ROOT" | sed 's/[^a-zA-Z0-9]/-/g')")
  [ -n "${SESSION_CONTEXT_TRANSCRIPT_ROOT:-}" ] &&
    sr_args+=(--root "$SESSION_CONTEXT_TRANSCRIPT_ROOT")
  [ -n "${CLAUDE_CODE_SESSION_ID:-}" ] && sr_args+=(--exclude "$CLAUDE_CODE_SESSION_ID")

  sr_json="$(timeout 5s node "$WT_ROOT/scripts/reports/session-report.mjs" "${sr_args[@]}" 2>/dev/null || true)"
  if [ -n "$sr_json" ]; then
    while read -r l; do
      [ -n "$l" ] && LINES+=("$l")
    done < <(
      printf '%s' "$sr_json" | jq -r --arg slug "$(wt_name "$WT_ROOT")" '
        (
          .sessions[0] // empty
          | select(.batchFactor > 0)
          | "Last session (\(.session[0:8]), \((.last // "")[0:10])): batch "
            + (((.batchFactor * 100) | round) / 100 | tostring)
            + " tool calls per tool-bearing turn, context p50 "
            + (((.context.p50 / 1000) | round) | tostring)
            + "k. Batching independent calls into one message divides the whole bill by that factor."
        ),
        (
          (.skipped // []) | map(select(.why == "too-large"))[0] // empty
          | "Not summarised above: \(.session[0:8])'"'"'s transcript is "
            + (((.bytes / 1000000) | round) | tostring)
            + " MB, over the session-start budget — `pnpm run session:report -- --session \(.session[0:8])` for its numbers."
        )' 2>/dev/null || true
    )
  fi
fi

emit "$(printf '%s\n' "${LINES[@]}")"
