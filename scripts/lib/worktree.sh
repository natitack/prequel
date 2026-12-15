#!/usr/bin/env bash
# Worktree identity and process ownership, sourced by dev-kill.sh and dev-start.sh.
# Functions only, safe under `set -e`. Layout: docs/multi-agent-workflow.md#where-worktrees-live.
# Ownership is by /proc/<pid>/cwd: cmdline and exe do not reliably name a worktree.

wt_worktree_root() {
  printf '%s' "${PREQUEL_WORKTREE_ROOT:-${XDG_DATA_HOME:-$HOME/.local/share}/prequel/worktrees}"
  return 0
}

wt_dest() {
  local repo
  repo="$(basename "${WT_MAIN:-$PWD}")"
  printf '%s/%s/%s/%s' "$(wt_worktree_root)" "$repo" "$1" "$repo"
  return 0
}

wt_name() {
  local root="${1%/}" base holder
  base="$(basename "$root")"
  holder="$(dirname "$root")"
  if [ "$(basename "$(dirname "$holder")")" = "$base" ]; then
    printf '%s' "$(basename "$holder")"
  else
    printf '%s' "$base"
  fi
  return 0
}

_wt_dev_of() {
  local p="$1"
  while [ -n "$p" ] && [ "$p" != "/" ] && [ ! -e "$p" ]; do p="$(dirname "$p")"; done
  stat -c %d "$p" 2>/dev/null || printf '%s' '?'
  return 0
}

# Two stores, one per device: pnpm copies rather than hardlinks across filesystems.
wt_store_dir() {
  local dir="${1:-${WT_ROOT:-$PWD}}"
  local data_store
  data_store="$(dirname "$(wt_worktree_root)")/.pnpm-store"
  if [ "$(_wt_dev_of "$dir")" = "$(_wt_dev_of "$data_store")" ]; then
    printf '%s' "$data_store"
  else
    printf '%s' "${WT_MAIN:-$dir}/.pnpm-store"
  fi
  return 0
}

# A gitdir that exists only in the other runtime makes git call the worktree prunable.
wt_foreign_gitdir() {
  local d="$PWD" gd
  while :; do
    if [ -f "$d/.git" ]; then
      gd="$(sed -n 's/^gitdir: //p' "$d/.git" | head -n 1)"
      [ -n "$gd" ] && [ ! -e "$gd" ] && { printf '%s\t%s' "$d" "$gd"; return 0; }
      return 1
    fi
    [ -e "$d/.git" ] && return 1
    [ "$d" = / ] && return 1
    d="$(dirname "$d")"
  done
}

# A bare `git worktree prune` would also drop the other runtime's live worktrees.
wt_prune_local() {
  local common entry gitfile tree
  common="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || return 0
  for entry in "$common"/worktrees/*/; do
    [ -f "${entry}gitdir" ] || continue
    [ -e "${entry}locked" ] && continue
    gitfile="$(head -n 1 "${entry}gitdir")"
    tree="${gitfile%/.git}"
    [ -n "$tree" ] || continue
    [ -e "$gitfile" ] && continue
    [ -d "$(dirname "$tree")" ] || continue
    rm -rf "${entry%/}"
  done
  return 0
}

wt_init() {
  WT_ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
  WT_NAME="$(wt_name "$WT_ROOT")"

  WT_ROOTS=()
  local line
  while IFS= read -r line; do
    case "$line" in
      "worktree "*) WT_ROOTS+=("${line#worktree }") ;;
    esac
  done < <(git worktree list --porcelain 2>/dev/null || true)

  [ ${#WT_ROOTS[@]} -eq 0 ] && WT_ROOTS=("$WT_ROOT")
  WT_MAIN="${WT_ROOTS[0]}"
  return 0
}

# Longest prefix, not first match: nested worktree roots are a layout choice.
wt_owner_of_path() {
  local path="$1" best="" root
  [ -z "$path" ] && { printf '%s' ""; return 0; }
  for root in "${WT_ROOTS[@]}"; do
    case "$path/" in
      "$root"/*)
        if [ "${#root}" -gt "${#best}" ]; then best="$root"; fi
        ;;
    esac
  done
  printf '%s' "$best"
  return 0
}

# Fails closed: an unreadable /proc/<pid>/cwd counts as not owned, so nothing is killed.
wt_owns_pid() {
  local pid="$1" cwd
  [ -z "$pid" ] && return 1
  cwd="$(readlink "/proc/$pid/cwd" 2>/dev/null)" || return 1
  [ -z "$cwd" ] && return 1
  [ "$(wt_owner_of_path "$cwd")" = "$WT_ROOT" ]
}

# Matches on `comm`, not argv: `pkill -f` would also match agent shells that mention the names.
wt_is_dev_comm() {
  local pid="$1" comm
  [ -z "$pid" ] && return 1
  comm="$(cat "/proc/$pid/comm" 2>/dev/null)" || return 1
  case "$comm" in
    # Node reports `MainThread` as comm for every node process, wrangler included.
    workerd | node | MainThread | tsc | tsx | vite | esbuild) return 0 ;;
    *) return 1 ;;
  esac
}

wt_proc_scan() {
  WT_PROC_CWDS="$(find /proc -maxdepth 2 -name cwd -printf '%h\t%l\n' 2>/dev/null | sed 's#^/proc/##')"
  return 0
}

wt_pids_in() {
  local root="${1%/}" want="${2:-live}" pid cwd ppid
  [ -n "${WT_PROC_CWDS+x}" ] || wt_proc_scan
  while IFS=$'\t' read -r pid cwd; do
    case "$cwd/" in "$root"/*) ;; *) continue ;; esac
    ppid="$(sed -n 's/^PPid:[[:space:]]*//p' "/proc/$pid/status" 2>/dev/null)"
    [ -n "$ppid" ] || continue
    if [ "$ppid" = 1 ]; then
      [ "$want" = orphan ] && printf '%s\n' "$pid"
    else
      [ "$want" = live ] && printf '%s\n' "$pid"
    fi
  done <<<"$WT_PROC_CWDS"
  return 0
}

wt_done_marker() {
  local gd
  gd="$(git -C "$1" rev-parse --absolute-git-dir 2>/dev/null)" || return 1
  printf '%s/prequel-done' "$gd"
  return 0
}

wt_now() {
  printf '%s' "${WORKTREE_NOW_EPOCH:-$(date +%s)}"
  return 0
}

# Seconds since HEAD or the top-level entries moved. The index is excluded, since
# `git status` from an editor rewrites it.
wt_idle_secs() {
  local root="${1%/}" gd f m newest=0
  gd="$(git -C "$root" rev-parse --absolute-git-dir 2>/dev/null)" || gd=''
  for f in "$root" ${gd:+"$gd/HEAD" "$gd/logs/HEAD" "$gd/ORIG_HEAD"}; do
    m="$(stat -c %Y "$f" 2>/dev/null)" || continue
    [ "$m" -gt "$newest" ] && newest="$m"
  done
  # A future-dated file counts as idle for 0 seconds, never as a negative age.
  m=$(( $(wt_now) - newest ))
  printf '%s' $(( m < 0 ? 0 : m ))
  return 0
}

# Offline or without `gh`, the table stays empty and every caller reads "not merged".
wt_load_merged_prs() {
  [ -n "${WT_MERGED_PRS+x}" ] && return 0
  WT_MERGED_PRS="$(timeout "${WORKTREE_GH_TIMEOUT:-20}" gh pr list --state merged --limit 300 \
    --json headRefName,headRefOid --jq '.[] | "\(.headRefOid) \(.headRefName)"' 2>/dev/null || true)"
  return 0
}

# Squash merges leave no ancestor on origin/main, so the pull request's recorded
# head is the evidence.
wt_pr_merged() {
  local branch="$1" tip="$2" oid name
  wt_load_merged_prs
  [ -n "$WT_MERGED_PRS" ] || return 1
  while read -r oid name; do
    [ "$name" = "$branch" ] || continue
    [ "$oid" = "$tip" ] && return 0
    git merge-base --is-ancestor "$tip" "$oid" >/dev/null 2>&1 && return 0
  done <<<"$WT_MERGED_PRS"
  return 1
}

wt_label() {
  local root="$1" branch
  [ -z "$root" ] && { printf '%s' "unknown"; return 0; }
  branch="$(git -C "$root" rev-parse --abbrev-ref HEAD 2>/dev/null || echo '?')"
  printf '%s (%s)' "$(wt_name "$root")" "$branch"
  return 0
}

# One `ss` pass for every port: a call per port is 21 subprocesses a sweep.
wt_port_pids() {
  declare -gA PORT_PIDS=()
  local port pid

  # The port is everything after the last colon of field 4, so IPv6 addresses parse too.
  while read -r port pid; do
    [ -z "$port" ] || [ -z "$pid" ] && continue
    case " ${PORT_PIDS[$port]:-} " in
      *" $pid "*) ;; # already recorded
      *) PORT_PIDS[$port]="${PORT_PIDS[$port]:-}${PORT_PIDS[$port]:+ }$pid" ;;
    esac
  done < <(
    ss -tlnpH 2>/dev/null | awk '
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
  return 0
}
