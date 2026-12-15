#!/usr/bin/env bash
# Survey of registered worktrees: slug, branch, dev slot, dirty, merged and age.
# `merged` fails closed: without origin/main and `gh`, every branch reads as unmerged.
# Sourced by worktree-prune.sh for the `wl_*` functions, so the print loop runs only when executed.
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/../lib/worktree.sh"

err() { echo "worktree:list: $*" >&2; }

_wl_slots_dir() {
  local cache="${XDG_CACHE_HOME:-$HOME/.cache}"
  printf '%s' "$cache/prequel/dev-slots"
  return 0
}

# The slot whose `owner.json` names <path>, or `—` when none does.
_wl_slot_of() {
  local path="$1" dir owner
  dir="$(_wl_slots_dir)"
  [ -d "$dir" ] || { printf '—'; return 0; }
  for owner in "$dir"/*/owner.json; do
    [ -f "$owner" ] || continue
    local claimed
    claimed="$(sed -n 's/.*"worktree"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$owner" 2>/dev/null)"
    if [ "$claimed" = "$path" ]; then
      printf '%s' "$(basename "$(dirname "$owner")")"
      return 0
    fi
  done
  printf '—'
}

# Age is the directory mtime, so it works for detached HEADs and orphan branches.
_wl_age() {
  local path="$1" now mtime secs
  now="$(wt_now)"
  mtime="$(stat -c %Y "$path" 2>/dev/null)" || { printf '?'; return 0; }
  secs=$(( now - mtime ))
  [ "$secs" -lt 0 ] && secs=0
  local mins=$(( secs / 60 ))
  [ "$mins" -lt 1 ] && mins=1
  if [ "$mins" -lt 60 ]; then
    printf '%dm' "$mins"
  elif [ "$mins" -lt 1440 ]; then
    printf '%dh' "$(( mins / 60 ))"
  else
    printf '%dd' "$(( mins / 1440 ))"
  fi
  return 0
}

wl_dirty() {
  [ -n "$(git -C "$1" status --porcelain 2>/dev/null)" ] && { printf 'dirty'; return 0; }
  printf 'clean'
  return 0
}

# `merged`, `no-commits` (tip already on origin/main) or `unmerged`; `—` when detached.
wl_merged() {
  local branch="$1"
  if [ "$branch" = "(detached)" ]; then printf '—'; return 0; fi
  if wt_pr_merged "${branch#refs/heads/}" "$(git rev-parse "$branch" 2>/dev/null)"; then
    printf 'merged'
  elif git merge-base --is-ancestor "$branch" origin/main >/dev/null 2>&1; then
    printf 'no-commits'
  else
    printf 'unmerged'
  fi
  return 0
}

# The slug: the path under the worktree root, minus the repo directory on each side.
_wl_slug() {
  local path="$1" root="${2%/}" rel repo
  case "$path" in
    "$root"/*)
      rel="${path#"$root"/}"
      repo="${rel%%/*}"
      case "$rel" in
        "$repo"/*/"$repo") rel="${rel#"$repo"/}"; rel="${rel%/"$repo"}" ;;
      esac
      printf '%s' "$rel"
      ;;
    "$root")   printf '.' ;;
    *)         printf '%s' "$path" ;;
  esac
  return 0
}

# Prints one row per worktree and returns; the caller decides the exit code. The last
# porcelain block has no trailing blank line, so it is flushed after the loop.
wl_print_survey() {
  local path='' branch='' line
  while IFS= read -r line; do
    case "$line" in
      "worktree "*)
        [ -n "$path" ] && _wl_print_row "$path" "$branch"
        path="${line#worktree }" branch='' ;;
      "branch "*)   branch="${line#branch }" ;;
      '') [ -n "$path" ] && _wl_print_row "$path" "$branch" && path='' && branch='' ;;
    esac
  done < <(git worktree list --porcelain 2>/dev/null)
  [ -n "$path" ] && _wl_print_row "$path" "$branch"
  return 0
}

_wl_print_row() {
  local path="$1" branch="${2:-}" slot status merged age
  [ -n "$branch" ] || branch='(detached)'
  slot="$( _wl_slot_of "$path")"
  status="$(wl_dirty "$path")"
  merged="$(wl_merged "$branch")"
  age="$(_wl_age "$path")"
  printf '%-24s %-42s %-5s %-7s %-10s %s\n' \
    "$(_wl_slug "$path" "$(wt_worktree_root)")" \
    "${branch#refs/heads/}" "$slot" "$status" "$merged" "$age"
  return 0
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    err "not inside a git repository"
    exit 1
  fi
  wl_print_survey
  exit 0
fi
