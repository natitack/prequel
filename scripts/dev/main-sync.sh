#!/bin/sh
# pnpm run main:sync: fast-forward the main checkout to origin/main, from it or any worktree.
# It refuses unless that checkout is on a clean `main` that can fast-forward, so an agent may run
# it. Plain sh, so it needs no Node. docs/multi-agent-workflow.md
set -eu

say() { printf '%s\n' "$*"; }

common=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || {
  say "main:sync: REFUSING: $(pwd) is not in a git checkout."
  exit 1
}
main=$(dirname "$common")

branch=$(git -C "$main" symbolic-ref --quiet --short HEAD 2>/dev/null) || branch=""
if [ "$branch" != main ]; then
  say "main:sync: REFUSING: the main checkout ($main) is on ${branch:-a detached HEAD}, not main."
  say "  Whoever switched it switches it back; this only ever fast-forwards main."
  exit 1
fi
if [ -n "$(git -C "$main" status --porcelain --untracked-files=no)" ]; then
  say "main:sync: REFUSING: the main checkout ($main) has changes to tracked files:"
  git -C "$main" status --short --untracked-files=no | head -10
  exit 1
fi

git -C "$main" fetch --quiet origin main
old=$(git -C "$main" rev-parse HEAD)
new=$(git -C "$main" rev-parse origin/main)
short() { git -C "$main" rev-parse --short "$1"; }

if [ "$old" = "$new" ]; then
  say "main:sync: the main checkout is at origin/main already ($(short "$new"))."
  exit 0
fi
if ! git -C "$main" merge-base --is-ancestor "$old" "$new"; then
  say "main:sync: REFUSING: main in the main checkout has commits origin/main does not."
  say "  $(short "$old") is not an ancestor of origin/main ($(short "$new")): a person resolves that."
  exit 1
fi

git -C "$main" merge --ff-only --quiet "$new"
say "main:sync: $main moved $(short "$old")..$(short "$new"), $(git -C "$main" rev-list --count "$old..$new") commit(s)."
if ! git -C "$main" diff --quiet "$old" "$new" -- pnpm-lock.yaml; then
  say "  pnpm-lock.yaml changed: run \`pnpm install\` in $main before running anything there."
fi
