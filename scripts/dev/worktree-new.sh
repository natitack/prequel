#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Create an agent worktree, provisioned and ready, in one call.
#
#   pnpm run worktree:new <slug> [--branch <name>] [--detach] [--base <ref>]
#
# Shaped as Claude Code's `WorktreeCreate` hook: stdout carries the path and nothing else.
# Exit: 0 ready; 1 not created; 2 usage; otherwise the init script's code, path still printed.
# ─────────────────────────────────────────────────────────────────────────────
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/../lib/worktree.sh"
wt_init

err() { echo "worktree:new: $*" >&2; }

# One stats row per stage, read by `pnpm run hooks:report -- --hook worktree-new`.
# shellcheck source=scripts/lib/hook-stats.sh
. "$SCRIPT_DIR/../lib/hook-stats.sh"
RUN_ID="$(printf '%s%s' "$$" "$RANDOM" | md5sum | cut -c1-8)"
STAGE_T0=$SECONDS
ROWS=''
stage_done() {
  ROWS+="$(hook_stats_row worktree-new 1 "$RUN_ID" "$1" "$(( SECONDS - STAGE_T0 ))" "${2:-pass}")"$'\n'
  STAGE_T0=$SECONDS
}

SLUG=''
BRANCH=''
BASE='origin/main'
DETACH=0

while [ $# -gt 0 ]; do
  case "$1" in
    --branch) BRANCH="${2-}"; [ -n "$BRANCH" ] || { err "--branch needs a value"; exit 2; }; shift 2 ;;
    --base)   BASE="${2-}";   [ -n "$BASE" ]   || { err "--base needs a value";   exit 2; }; shift 2 ;;
    --detach) DETACH=1; shift ;;
    -h|--help)
      sed -n '3,6p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//' >&2
      exit 0 ;;
    -*) err "unknown option '$1'"; exit 2 ;;
    *)  [ -z "$SLUG" ] || { err "unexpected argument '$1' (slug already given as '$SLUG')"; exit 2; }
        SLUG="$1"; shift ;;
  esac
done

[ -n "$SLUG" ] || { err "usage: worktree:new <slug> [--branch <name>] [--detach] [--base <ref>]"; exit 2; }
[ "$DETACH" -eq 1 ] && [ -n "$BRANCH" ] && { err "--detach and --branch are mutually exclusive"; exit 2; }

# `/` nests, as Claude Code's WorktreeCreate passes names with it; `..` is refused.
case "$SLUG" in
  /*|*/) err "slug must not start or end with '/': '$SLUG'"; exit 2 ;;
  *..*)  err "slug must not contain '..': '$SLUG'"; exit 2 ;;
esac
if ! printf '%s' "$SLUG" | grep -qE '^[A-Za-z0-9._/-]+$'; then
  err "slug may contain only letters, digits, '.', '_', '-' and '/': '$SLUG'"
  exit 2
fi

DEST="$(wt_dest "$SLUG")"

# Only this runtime's stale registry entries are cleared, never the other runtime's.
wt_prune_local

# Finished worktrees are swept here, detached: no session can remove its own tree.
if [ "${PREQUEL_WORKTREE_SWEEP:-1}" != 0 ]; then
  (setsid bash "$SCRIPT_DIR/worktree-prune.sh" --auto >/dev/null 2>&1 </dev/null &)
fi

# Reuse keeps the tree but still provisions it: an editor-made tree may be unusable.
REUSE=0
while IFS= read -r existing; do
  [ "$existing" = "$DEST" ] && REUSE=1
done < <(git worktree list --porcelain 2>/dev/null | awk '/^worktree /{print substr($0,10)}')

if [ "$REUSE" -eq 1 ]; then
  err "already a worktree — reusing $DEST"
elif [ -e "$DEST" ]; then
  err "$DEST already exists and is not a registered worktree. Remove it, or pick another slug."
  exit 1
fi

if [ "$REUSE" -eq 0 ]; then
[ "$DETACH" -eq 1 ] || [ -n "$BRANCH" ] || BRANCH="$SLUG"

FETCH_TIMEOUT="${WORKTREE_FETCH_TIMEOUT:-30}"
case "$BASE" in
  origin/*)
    { timeout "$FETCH_TIMEOUT" git fetch --quiet origin "${BASE#origin/}" 2>/dev/null \
      || err "could not fetch $BASE — using the local copy"; } &
    ;;
esac
if [ "$DETACH" -eq 0 ] && ! git show-ref --quiet --verify "refs/heads/$BRANCH"; then
  timeout "$FETCH_TIMEOUT" git fetch --quiet origin "+refs/heads/$BRANCH:refs/remotes/origin/$BRANCH" 2>/dev/null &
fi
wait
stage_done fetch

mkdir -p "$(dirname "$DEST")" || { err "cannot create $(dirname "$DEST")"; exit 1; }

# An origin-only branch tracks origin: cutting it from `$BASE` would run main's code under its name.
ADD_ARGS=()
if [ "$DETACH" -eq 1 ]; then
  ADD_ARGS=(--detach "$DEST" "$BASE")
  WHAT="detached at $BASE"
else
  if git show-ref --quiet --verify "refs/heads/$BRANCH"; then
    ADD_ARGS=("$DEST" "$BRANCH")
    WHAT="existing branch $BRANCH"
  elif git show-ref --quiet --verify "refs/remotes/origin/$BRANCH"; then
    ADD_ARGS=(--track -b "$BRANCH" "$DEST" "origin/$BRANCH")
    WHAT="existing remote branch $BRANCH, tracking origin/$BRANCH"
  else
    ADD_ARGS=(-b "$BRANCH" "$DEST" "$BASE")
    WHAT="new branch $BRANCH from $BASE"
  fi
fi

# `PREQUEL_WORKTREE_NEW` stops the post-checkout hook starting a second provisioning run.
err "creating $DEST ($WHAT)"
if ! PREQUEL_WORKTREE_NEW=1 git -c checkout.workers=0 worktree add "${ADD_ARGS[@]}" >&2; then
  err "git worktree add failed."
  rmdir "$(dirname "$DEST")" 2>/dev/null || true
  exit 1
fi
stage_done add
fi

# Pinned here too: the new tree's init script may predate the per-device store and copy files.
export pnpm_config_store_dir="$(wt_store_dir "$DEST")"
export npm_config_store_dir="$pnpm_config_store_dir"
mkdir -p "$pnpm_config_store_dir" 2>/dev/null || true
err "pnpm store: $pnpm_config_store_dir"

INIT_EXIT=0
if ( cd "$DEST" && bash scripts/dev/worktree-init.sh ) 1>&2; then
  :
else
  INIT_EXIT=$?
  err ""
  err "Provisioning reported a problem. The worktree exists and its path is below,"
  err "but it may lack deps, built dist/ or git hooks — see the init output"
  err "above for the specific failure. From inside it, run: pnpm run worktree:init"
fi

stage_done init "$([ "$INIT_EXIT" -eq 0 ] && echo pass || echo fail)"
{
  printf '%s' "$ROWS"
  hook_stats_row worktree-new 1 "$RUN_ID" _total "$SECONDS" \
    "$([ "$INIT_EXIT" -eq 0 ] && echo pass || echo fail)" "\"worktree\":\"$SLUG\""
} | hook_stats_append

printf '%s\n' "$DEST"
exit "$INIT_EXIT"
