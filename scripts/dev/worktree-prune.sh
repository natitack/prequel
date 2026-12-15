#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# The sweep: reclaim finished agent worktrees, from outside them.
#
#   pnpm run worktree:prune [--dry-run] [--force] [--under <dir>] [--auto]
#
# A session cannot remove the tree it stands in, so this does it, by hand or from
# `worktree:new`, the post-checkout hook and the container's post-start (`--auto`).
# docs/multi-agent-workflow.md#finishing-a-worktree
# ─────────────────────────────────────────────────────────────────────────────

# Finished: marked by `worktree:remove`, its tip in a merged pull request, or no commits of
# its own and idle `WORKTREE_IDLE_HOURS`, or untouched `WORKTREE_STALE_DAYS` (discards changes).
# Taken only when unoccupied, unlocked, and past the boot grace (unless marked or forced).
#
# Each removal runs worktree-remove.sh, which re-checks, so a changed tree is still refused.
#
# Without --dry-run, also clears orphan directories, dead entries, merged branches and orphans.
#
# --auto writes the output to the cache instead, at most hourly.
#
# Exit: 0 swept; 1 a worktree-remove.sh refusal; 2 usage.
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/worktree-list.sh"

err() { echo "worktree:prune: $*" >&2; }
usage() {
  err "usage: worktree:prune [--dry-run] [--force] [--under <dir>] [--auto]"
  exit 2
}

DRY_RUN=0
FORCE=0
AUTO=0
# The default scope is the worktree root: a sweep run unscoped would take trees it never made.
UNDER=''
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1; shift ;;
    --force)   FORCE=1; shift ;;
    --auto)    AUTO=1; shift ;;
    --under)   [ $# -ge 2 ] || usage; UNDER="$2"; shift 2 ;;
    -h|--help) sed -n '3,6p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//' >&2; exit 0 ;;
    *)         err "unknown option '$1'"; usage ;;
  esac
done

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  [ "$AUTO" -eq 1 ] && exit 0
  err "not inside a git repository"
  exit 1
fi

STATE="${XDG_CACHE_HOME:-$HOME/.cache}/prequel/worktree-prune"
if [ "$AUTO" -eq 1 ]; then
  mkdir -p "$STATE" 2>/dev/null || exit 0
# One sweep at a time, and at most one an hour, since every new worktree asks for one.
  exec 8>"$STATE/lock"
  flock -n 8 || exit 0
  last="$(stat -c %Y "$STATE/stamp" 2>/dev/null || echo 0)"
  [ $(( $(wt_now) - last )) -ge "${WORKTREE_SWEEP_INTERVAL_S:-3600}" ] || exit 0
  : >"$STATE/stamp"
  exec >"$STATE/last.log" 2>&1
fi

# `--show-toplevel` inside a worktree names that worktree, so the first entry is taken.
MAIN="$(git worktree list --porcelain 2>/dev/null | sed -n '1s/^worktree //p')"
SELF="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
[ -n "$MAIN" ] || MAIN="$SELF"
ROOT="$(wt_worktree_root)"
[ -n "$UNDER" ] || UNDER="$ROOT"
UNDER="${UNDER%/}"
IDLE_HOURS="${WORKTREE_IDLE_HOURS:-24}"
GRACE_HOURS="${WORKTREE_BOOT_GRACE_HOURS:-24}"
STALE_SECS=$(( ${WORKTREE_STALE_DAYS:-7} * 86400 ))
# The container's uptime: pid 1's age, unless a test names the boot epoch.
if [ -n "${WORKTREE_BOOT_EPOCH:-}" ]; then
  UP_SECS=$(( $(wt_now) - WORKTREE_BOOT_EPOCH ))
else
  UP_SECS="$(ps -o etimes= -p 1 2>/dev/null | tr -d ' ')"
  UP_SECS="${UP_SECS:-999999999}"
fi

# Stale refs only keep a tree that could go, so an offline fetch is not a failure.
timeout "${WORKTREE_FETCH_TIMEOUT:-60}" git fetch --quiet --prune origin >/dev/null 2>&1 || true

_occupants() {
  wt_pids_in "$1" live
  return 0
}

wt_proc_scan
DECLINED=0

# Asks `gh` by name for a branch the newest-300 merged table lacks; `gh` gets no stdin.
_pr_merged_older() {
  local branch="$1" tip="$2" oid name
  [ -n "$WT_MERGED_PRS" ] || return 1
  grep -q " $branch\$" <<<"$WT_MERGED_PRS" && return 1
  while read -r oid name; do
    [ "$name" = "$branch" ] || continue
    [ "$oid" = "$tip" ] && return 0
    git merge-base --is-ancestor "$tip" "$oid" >/dev/null 2>&1 && return 0
  done < <(timeout "${WORKTREE_GH_TIMEOUT:-20}" gh pr list --state merged --head "$branch" --limit 20 \
    --json headRefName,headRefOid --jq '.[] | "\(.headRefOid) \(.headRefName)"' 2>/dev/null </dev/null || true)
  return 1
}

# Edits nobody committed still count as someone working.
_quiet_secs() {
  local path="$1" quiet newest=0 f m
  quiet="$(wt_idle_secs "$path")"
  while IFS= read -r f; do
    f="${f:3}"
    f="${f##* -> }"
    m="$(find "$path/$f" -printf '%T@\n' 2>/dev/null | sort -n | tail -n 1)"
    m="${m%.*}"
    [ -n "$m" ] && [ "$m" -gt "$newest" ] && newest="$m"
  done < <(git --no-optional-locks -C "$path" status --porcelain 2>/dev/null)
  m=$(( $(wt_now) - newest ))
  [ "$m" -lt 0 ] && m=0
  [ "$newest" -gt 0 ] && [ "$m" -lt "$quiet" ] && quiet="$m"
  printf '%s' "$quiet"
  return 0
}

_stale_cost() {
  local path="$1" short="$2" dirty ahead out=''
  dirty="$(git --no-optional-locks -C "$path" status --porcelain 2>/dev/null | wc -l)"
  ahead="$(git -C "$path" log --oneline HEAD --not --remotes 2>/dev/null | wc -l)"
  [ "$dirty" -gt 0 ] && out="$dirty uncommitted change(s) discarded"
  if [ "$ahead" -gt 0 ] && [ "$4" -eq 0 ]; then
    out="${out:+$out; }$ahead commit(s) on no remote, kept on branch ${short:-kept/$3}"
  fi
  printf '%s' "$out"
  return 0
}

_classify() {
  local path="$1" branch="$2" locked="$3"
  local slug short tip marker mark_sha='' mark_flag='' why='' force="$FORCE" pr=0 older=0 idle n stale=0
  case "$path/" in "$UNDER"/*) ;; *) return 0 ;; esac
  [ "$path" = "$MAIN" ] && return 0
  slug="$(_wl_slug "$path" "$ROOT")"
  short="${branch#refs/heads/}"

  if [ ! -d "$path" ]; then
    echo "keeping $slug (its directory is not here — another runtime's worktree)"
    return 0
  fi
  if [ "$path" = "$SELF" ]; then
    echo "keeping $slug (the worktree this runs in)"
    return 0
  fi
  if [ "$locked" -eq 1 ]; then
    echo "keeping $slug (locked)"
    return 0
  fi
  tip="$(git -C "$path" rev-parse HEAD 2>/dev/null)" || tip=''
  if [ -z "$tip" ]; then
    echo "keeping $slug (git cannot read it)"
    return 0
  fi

  marker="$(wt_done_marker "$path" 2>/dev/null)" || marker=''
  if [ -n "$marker" ] && [ -f "$marker" ]; then
    read -r mark_sha mark_flag <"$marker" || true
    if [ "$mark_sha" = "$tip" ]; then
      why='marked finished'
      [ "$mark_flag" = force ] && force=1
    fi
  fi
  if [ -n "$branch" ] && wt_pr_merged "$short" "$tip"; then
    pr=1
  elif [ -n "$branch" ] && _pr_merged_older "$short" "$tip"; then
    pr=1
    older=1
  fi
  if [ "$pr" -eq 1 ]; then
    [ -n "$why" ] || why='pull request merged'
  fi
  if [ -z "$why" ] && git merge-base --is-ancestor "$tip" origin/main >/dev/null 2>&1; then
    idle="$(wt_idle_secs "$path")"
    if [ "$idle" -lt $(( IDLE_HOURS * 3600 )) ]; then
      echo "keeping $slug (no commits yet — idle $(( idle / 3600 ))h of ${IDLE_HOURS}h)"
      return 0
    fi
    why="no commits of its own, idle $(( idle / 3600 ))h"
  fi
  idle="$(_quiet_secs "$path")"
  if [ "$idle" -ge "$STALE_SECS" ]; then
    stale=1
    force=1
    n="$(_stale_cost "$path" "$short" "$slug" "$pr")"
    why="${why:+$why, }untouched $(( idle / 86400 ))d${n:+ — $n}"
  fi
  if [ -z "$why" ]; then
    echo "keeping $slug (unfinished — ${short:-a detached HEAD} has work no merged pull request contains)"
    return 0
  fi

  n="$(_occupants "$path" | wc -l)"
  if [ "$n" -gt 0 ]; then
    echo "keeping $slug ($why, but occupied — $n process(es) live in it)"
    return 0
  fi
  n="$(_wl_slot_of "$path")"
  if [ "$n" != '—' ]; then
    echo "keeping $slug ($why, but it holds dev slot $n)"
    return 0
  fi
  # Just after a start no tree is occupied, so only a mark bypasses the boot grace.
  if [ "$why" != 'marked finished' ] && [ "$FORCE" -eq 0 ] && [ "$UP_SECS" -lt $(( GRACE_HOURS * 3600 )) ]; then
    n="$(( UP_SECS / 60 ))m"
    [ "$UP_SECS" -ge 7200 ] && n="$(( UP_SECS / 3600 ))h"
    echo "keeping $slug ($why, but the container started $n ago — its session may return; ${GRACE_HOURS}h grace)"
    return 0
  fi
  if [ "$force" -eq 0 ]; then
    n="$(git --no-optional-locks -C "$path" status --porcelain 2>/dev/null | wc -l)"
    if [ "$n" -gt 0 ]; then
      echo "keeping $slug ($why, but dirty — $n uncommitted change(s))"
      return 0
    fi
    if [ "$pr" -eq 0 ]; then
      n="$(git -C "$path" log --oneline HEAD --not --remotes 2>/dev/null | wc -l)"
      if [ "$n" -gt 0 ]; then
        echo "keeping $slug ($why, but $n commit(s) are on no remote)"
        return 0
      fi
    fi
  fi

  if [ "$DRY_RUN" -eq 1 ]; then
    echo "would remove $slug ($why)"
    return 0
  fi
  if [ "$stale" -eq 1 ] && [ -z "$branch" ] \
    && [ -n "$(git -C "$path" log --oneline -1 HEAD --not --remotes 2>/dev/null)" ]; then
    git branch -f "kept/$slug" "$tip" >/dev/null 2>&1 || true
  fi
  local args=("$path")
  # worktree-remove.sh cannot see the checks made here, so it gets --force for them.
  { [ "$force" -eq 1 ] || [ "$older" -eq 1 ]; } && args+=(--force)
  [ "$pr" -eq 1 ] && args+=(--delete-branch)
  if bash "$SCRIPT_DIR/worktree-remove.sh" "${args[@]}" >&2; then
    echo "removed $slug ($why)"
  else
    err "worktree:remove declined $slug"
    DECLINED=1
  fi
  return 0
}

_path=''; _branch=''; _locked=0
declare -A REGISTERED=()
while IFS= read -r line; do
  case "$line" in
    "worktree "*)
      [ -n "$_path" ] && _classify "$_path" "$_branch" "$_locked"
      _path="${line#worktree }" _branch='' _locked=0
      REGISTERED[$_path]=1 ;;
    "branch "*) _branch="${line#branch }" ;;
    locked*)    _locked=1 ;;
    '') [ -n "$_path" ] && _classify "$_path" "$_branch" "$_locked" && _path='' ;;
  esac
done < <(git worktree list --porcelain 2>/dev/null)
[ -n "$_path" ] && _classify "$_path" "$_branch" "$_locked"

REPO_NAME="$(basename "$MAIN")"

# Directories git holds no entry for, swept only in the root's own scope.
if [ "$UNDER" = "${ROOT%/}" ]; then
  for _dir in "$UNDER"/*/ "$UNDER/$REPO_NAME"/*/"$REPO_NAME"/; do
    _dir="${_dir%/}"
    [ -d "$_dir" ] && [ ! -L "$_dir" ] || continue
    [ "$_dir" = "$UNDER/$REPO_NAME" ] && continue
    [ -n "${REGISTERED[$_dir]:-}" ] && continue
    _name="$(_wl_slug "$_dir" "$ROOT")"
    _idle="$(wt_idle_secs "$_dir")"
    [ "$_idle" -ge "$STALE_SECS" ] || { echo "keeping orphan $_name (git holds no entry for it — untouched $(( _idle / 86400 ))d of $(( STALE_SECS / 86400 ))d)"; continue; }
    _why="git holds no entry for it, untouched $(( _idle / 86400 ))d"
    if [ "$(wt_pids_in "$_dir" live | wc -l)" -gt 0 ]; then
      echo "keeping orphan $_name ($_why, but occupied)"
    elif [ "$FORCE" -eq 0 ] && [ "$UP_SECS" -lt $(( GRACE_HOURS * 3600 )) ]; then
      echo "keeping orphan $_name ($_why, but the container started recently; ${GRACE_HOURS}h grace)"
    elif [ "$DRY_RUN" -eq 1 ]; then
      echo "would remove orphan $_name ($_why)"
    elif rm -rf -- "$_dir"; then
      echo "removed orphan $_name ($_why)"
    fi
  done
fi

# Local branches of merged pull requests that no worktree holds: the work is on main.
wt_load_merged_prs
declare -A MERGED_NAME=()
SPENT=()
while read -r _oid _name; do
  [ -n "$_name" ] && MERGED_NAME[$_name]=1
done <<<"$WT_MERGED_PRS"
while read -r name tip held; do
  [ -n "$name" ] && [ -z "$held" ] || continue
  [ "$name" = main ] && continue
  # The table first: asking git about each branch costs more than the rest of the sweep.
  [ -n "${MERGED_NAME[$name]:-}" ] || continue
  wt_pr_merged "$name" "$tip" || continue
  SPENT+=("$name")
done < <(git for-each-ref --format='%(refname:short) %(objectname) %(worktreepath)' refs/heads 2>/dev/null)
# One `git branch -D` for them all: each call rewrites refs on the shared `.git`.
if [ "${#SPENT[@]}" -gt 0 ]; then
  if [ "$DRY_RUN" -eq 1 ]; then
    printf 'would delete branch %s (pull request merged)\n' "${SPENT[@]}"
  elif git branch -D "${SPENT[@]}" >/dev/null 2>&1; then
    printf 'deleted branch %s (pull request merged)\n' "${SPENT[@]}"
  fi
fi

if [ "$DRY_RUN" -eq 0 ]; then
  # The directory a tree sat in is named for it; an editor that removed the tree leaves it.
  for holder in "$ROOT/$REPO_NAME"/*/; do
    [ -d "$holder" ] && rmdir "$holder" 2>/dev/null
  done
  wt_prune_local

  # Processes nothing owns: an MCP server outlives its killed wrapper, or runs from a deleted cwd.
  if [ "${WORKTREE_PRUNE_ORPHANS:-1}" = 1 ]; then
    while IFS=$'\t' read -r pid cwd; do
      [ -n "$pid" ] || continue
      [ "$(sed -n 's/^PPid:[[:space:]]*//p' "/proc/$pid/status" 2>/dev/null)" = 1 ] || continue
      case "$cwd" in
        *' (deleted)') ;;
        *) tr '\0' ' ' <"/proc/$pid/cmdline" 2>/dev/null \
             | grep -q '@cloudflare/mcp-server-cloudflare/dist/index\.js' || continue ;;
      esac
      kill "$pid" 2>/dev/null && echo "killed orphan $pid ($(tr '\0' ' ' <"/proc/$pid/cmdline" 2>/dev/null | cut -c1-80))"
    done <<<"$WT_PROC_CWDS"
  fi
fi

[ "$AUTO" -eq 1 ] && exit 0
exit "$DECLINED"
