#!/usr/bin/env bash
# pnpm run worktree:remove <slug|path> [--force] [--delete-branch]: remove an agent worktree,
# refusing uncommitted or unpushed work unless `--force`. Inside the tree it names, it marks the
# tree done for the sweep instead, and the branch survives unless `--delete-branch`. Exits 0
# removed, 1 refused, 2 bad usage. docs/multi-agent-workflow.md#finishing-a-worktree
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/../lib/worktree.sh"
wt_init

err() { echo "worktree:remove: $*" >&2; }

TARGET=''
FORCE=0
DELETE_BRANCH=0

while [ $# -gt 0 ]; do
  case "$1" in
    --force) FORCE=1; shift ;;
    --delete-branch) DELETE_BRANCH=1; shift ;;
    -h|--help) sed -n '2,/^[^#]/{/^#/p;}' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//' >&2; exit 0 ;;
    -*) err "unknown option '$1'"; exit 2 ;;
    *)  [ -z "$TARGET" ] || { err "unexpected argument '$1'"; exit 2; }
        TARGET="$1"; shift ;;
  esac
done

[ -n "$TARGET" ] || { err "usage: worktree:remove <slug|path> [--force] [--delete-branch]"; exit 2; }

# A bare slug is found in the one layout (wt_dest) or directly under the root; a path as given.
case "$TARGET" in
  /*) DEST="$TARGET" ;;
  *)
    DEST="$(wt_dest "$TARGET")"
    [ -e "$DEST" ] || [ ! -e "$(wt_worktree_root)/$TARGET" ] || DEST="$(wt_worktree_root)/$TARGET"
    ;;
esac
DEST="${DEST%/}"

if [ "$DEST" = "$WT_MAIN" ]; then
  err "refusing to remove the MAIN checkout ($WT_MAIN)."
  exit 1
fi
SELF=0
[ "$DEST" = "$WT_ROOT" ] && SELF=1

REGISTERED=0
while IFS= read -r existing; do
  [ "$existing" = "$DEST" ] && REGISTERED=1
done < <(git worktree list --porcelain 2>/dev/null | awk '/^worktree /{print substr($0,10)}')

if [ "$REGISTERED" -eq 0 ]; then
  if [ -e "$DEST" ]; then
    err "$DEST exists but git does not know it as a worktree."
    err "If it is an orphan, remove the directory yourself; git holds no entry for it."
    exit 1
  fi
  err "no worktree at $DEST — nothing to do."
  wt_prune_local
  exit 0
fi

BRANCH="$(git -C "$DEST" rev-parse --abbrev-ref HEAD 2>/dev/null || echo '')"

if [ "$FORCE" -eq 0 ]; then
  REFUSE=0
  DIRTY="$(git -C "$DEST" status --porcelain 2>/dev/null | wc -l)"
  if [ "$DIRTY" -gt 0 ]; then
    err "$DEST has $DIRTY uncommitted change(s):"
    git -C "$DEST" status --short >&2
    REFUSE=1
  fi
  # Commits on no remote are the real loss; after a squash merge, the merged PR says they landed.
  UNPUSHED="$(git -C "$DEST" log --oneline HEAD --not --remotes 2>/dev/null | wc -l)"
  if [ "$UNPUSHED" -gt 0 ] && [ "$BRANCH" != "HEAD" ] \
    && wt_pr_merged "$BRANCH" "$(git -C "$DEST" rev-parse HEAD 2>/dev/null)"; then
    UNPUSHED=0
  fi
  if [ "$UNPUSHED" -gt 0 ]; then
    err "${BRANCH:-HEAD} has $UNPUSHED commit(s) on no remote:"
    git -C "$DEST" log --oneline HEAD --not --remotes >&2
    REFUSE=1
  fi
  if [ "$REFUSE" -eq 1 ]; then
    err ""
    err "Refusing to remove it. Push or commit first, or re-run with --force."
    exit 1
  fi
fi

if [ "$SELF" -eq 1 ]; then
  MARKER="$(wt_done_marker "$DEST")" || { err "cannot find this worktree's git directory."; exit 1; }
  printf '%s%s\n' "$(git -C "$DEST" rev-parse HEAD 2>/dev/null)" "$([ "$FORCE" -eq 1 ] && echo ' force')" >"$MARKER"
  err "marked $DEST as finished."
  err "Nothing else to do: the sweep (worktree:prune) removes it once no process lives in it."
  err "A new commit here takes the mark back."
  exit 0
fi

if [ "$FORCE" -eq 0 ]; then
  mapfile -t LIVING < <(wt_pids_in "$DEST" live)
  if [ "${#LIVING[@]}" -gt 0 ]; then
    err "$DEST has ${#LIVING[@]} process(es) living in it:"
    ps -o pid=,args= -p "$(IFS=,; echo "${LIVING[*]}")" 2>/dev/null | cut -c1-120 | head -n 5 >&2
    err "Refusing to remove it under them. Run worktree:remove from inside it to mark it"
    err "finished, or re-run with --force."
    exit 1
  fi
fi

# A dev stack whose terminal closed keeps its ports and cannot outlive its directory.
mapfile -t ORPHANS < <(wt_pids_in "$DEST" orphan)
[ "${#ORPHANS[@]}" -eq 0 ] || kill "${ORPHANS[@]}" 2>/dev/null || true

NAME="$(wt_name "$DEST")"
err "removing $DEST${BRANCH:+ (branch $BRANCH)}"
if ! git worktree remove --force "$DEST" >&2; then
  err "git worktree remove failed."
  exit 1
fi
# Keyed as registryPathFor (scripts/lib/dev-ports.mjs) keys it: name, then path hash.
CACHE="${XDG_CACHE_HOME:-$HOME/.cache}/prequel"
rm -rf "$CACHE/wrangler-registry/$(basename "$DEST")-$(printf '%s' "$DEST" | sha256sum | cut -c1-8)"
rm -f "$CACHE/worktree-init/$NAME.log" "$CACHE/worktree-init/$NAME.status"
# The directory the tree sat in is named for it and holds nothing else.
[ "$(wt_name "$DEST")" = "$(basename "$DEST")" ] || rmdir "$(dirname "$DEST")" 2>/dev/null || true
wt_prune_local

if [ "$DELETE_BRANCH" -eq 1 ] && [ -n "$BRANCH" ] && [ "$BRANCH" != "HEAD" ]; then
  if git branch -D "$BRANCH" >&2; then
    err "deleted branch $BRANCH"
  else
    err "could not delete branch $BRANCH — the worktree is gone regardless."
  fi
fi

err "done."
