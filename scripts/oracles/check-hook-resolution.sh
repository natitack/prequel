#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Each hook must run the copy belonging to the tree it acts on: `core.hooksPath` is relative and
# shared by every worktree, and `git push` does not chdir to the work tree before it runs.
# Two fixes are checked: `worktree-init.sh` writes an absolute `core.hooksPath`, and each hook
# re-execs from its own work tree. Nothing else notices a dropped guard.
# A diff of stage lists against the main checkout is not checked: those differ legitimately.
# `REPO_ROOT` comes from `BASH_SOURCE`, so the check speaks only for the checkout it is in.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$(dirname "$SCRIPT_DIR")")"

ROOT="$REPO_ROOT"
if [[ $# -gt 1 ]]; then
  echo "usage: check-hook-resolution.sh [<checkout-root>]" >&2
  exit 2
fi
if [[ $# -eq 1 ]]; then
  case "$1" in
    -*)
      echo "check-hook-resolution.sh takes no options; its only argument is a checkout root (tests only). Got '$1'." >&2
      exit 2
      ;;
  esac
  [[ -d $1 ]] || {
    echo "check-hook-resolution.sh: '$1' is not a directory." >&2
    exit 2
  }
  ROOT="$(cd -P "$1" && pwd)"
fi

ERRORS=0
CHECKED=0
err() {
  echo "ERROR: $*"
  ERRORS=$((ERRORS + 1))
}

# The guard is matched by its three tokens, so rewording its comment does not break the check.
declare -A GUARD_EXEC=(
  [pre-push]='exec bash "$prepush_want/pre-push"'
  [pre-commit]='exec bash "$_pc_want/pre-commit"'
)
declare -A GUARD_SELF=([pre-push]='prepush_self=' [pre-commit]='_pc_self=')
declare -A GUARD_WANT=([pre-push]='prepush_want=' [pre-commit]='_pc_want=')

# The guard must come before the first line that depends on the working directory.
declare -A ANCHOR=(
  [pre-push]='cd "$(git rev-parse --show-toplevel)"'
  [pre-commit]='LOG_FILE=$(mktemp'
)

for hook in pre-push pre-commit; do
  file="$ROOT/.husky/$hook"
  if [[ ! -f $file ]]; then
    err ".husky/$hook does not exist — the local gate rests on it."
    echo "       Fix: git checkout -- .husky/$hook"
    continue
  fi
  CHECKED=$((CHECKED + 1))

  missing=()
  for tok in "${GUARD_SELF[$hook]}" "${GUARD_WANT[$hook]}" "${GUARD_EXEC[$hook]}"; do
    grep -qF -- "$tok" "$file" || missing+=("$tok")
  done
  if ((${#missing[@]})); then
    err ".husky/$hook has no hook-resolution guard (missing: ${missing[*]})."
    echo "       Without it, a push or commit whose hook resolves into ANOTHER checkout runs"
    echo "       that checkout's stage list against THIS work tree's files, and says nothing."
    echo "       Fix: restore the guard block from git — it belongs immediately after the"
    echo "       \`exec bash \"\$0\" \"\$@\"\` line and above '${ANCHOR[$hook]}':"
    echo "           git show origin/main:.husky/$hook | sed -n '/^case \$0 in/,/^unset /p'"
  fi

  guard_line=$(grep -nF -- "${GUARD_SELF[$hook]}" "$file" | head -1 | cut -d: -f1 || true)
  anchor_line=$(grep -nF -- "${ANCHOR[$hook]}" "$file" | head -1 | cut -d: -f1 || true)
  if [[ -z $anchor_line ]]; then
    err ".husky/$hook no longer contains the line this oracle orders the guard against:"
    echo "           ${ANCHOR[$hook]}"
    echo "       The hook was restructured. Confirm by hand that the guard still runs before"
    echo "       the first line whose behaviour depends on the process CWD, then update"
    echo "       ANCHOR[$hook] in scripts/oracles/check-hook-resolution.sh to name that line."
  elif [[ -n $guard_line ]] && ((guard_line > anchor_line)); then
    err ".husky/$hook runs its guard at line $guard_line, AFTER '${ANCHOR[$hook]}' (line $anchor_line)."
    echo "       By then the wrong copy has already acted on this work tree, and \$0 has been"
    echo "       renamed by the cd. Move the guard block above line $anchor_line."
  fi

  mode=$(git -C "$ROOT" ls-files -s -- ".husky/$hook" 2>/dev/null | awk '{print $1}')
  if [[ ${mode:-} != 100755 ]]; then
    err ".husky/$hook is mode ${mode:-<untracked>} in the index, not 100755."
    echo "       git does not run a non-executable hook, so the gate silently stops existing."
    echo "       Fix: chmod +x .husky/$hook && git update-index --chmod=+x .husky/$hook"
  fi
done

# git's own lookup must land in this checkout, whether `core.hooksPath` is relative or absolute.
top=$(git -C "$ROOT" rev-parse --show-toplevel 2>/dev/null || true)
if [[ -z $top ]]; then
  err "'$ROOT' is not inside a git work tree, so hook resolution cannot be checked."
else
  hp=$(git -C "$ROOT" rev-parse --git-path hooks/pre-push 2>/dev/null || true)
  case "$hp" in
    /*) resolved="$hp" ;;
    *) resolved="$top/$hp" ;;
  esac
  resolved_dir=$(cd -P "$(dirname "$resolved")" 2>/dev/null && pwd -P || true)
  want_dir=$(cd -P "$top/.husky/_" 2>/dev/null && pwd -P || true)
  if [[ -z $resolved_dir ]]; then
    err "git resolves the pre-push hook to '$resolved', which does not exist."
    echo "       .husky/_ is gitignored, so an unprovisioned worktree has no hooks at all and"
    echo "       every commit and push here runs ZERO checks, silently."
    echo "       Fix: pnpm run worktree:init   (or pnpm install in the main checkout)"
  elif [[ $resolved_dir != "$want_dir" ]]; then
    err "git resolves the pre-push hook to $resolved_dir, not $want_dir."
    echo "       Commits and pushes here would run ANOTHER checkout's hook scripts against"
    echo "       these files. core.hooksPath is shared across every worktree, so the fix is"
    echo "       per-worktree, never a change to the shared value:"
    echo "           git config extensions.worktreeConfig true"
    echo "           git -C '$top' config --worktree core.hooksPath '$top/.husky/_'"
    echo "       or just re-run: pnpm run worktree:init"
  fi
fi

for shim in pre-push pre-commit; do
  if [[ ! -x "$ROOT/.husky/_/$shim" ]]; then
    err ".husky/_/$shim is missing or not executable — no $shim hook runs here."
    echo "       Fix: pnpm run worktree:init   (or pnpm install in the main checkout)"
  fi
done
if [[ ! -f "$ROOT/.husky/_/h" ]]; then
  err ".husky/_/h is missing — the shims source it, so every hook exits doing nothing."
  echo "       Fix: pnpm run worktree:init"
elif ! grep -qE 'dirname.*"\$0"' "$ROOT/.husky/_/h"; then
  # Coupled to husky's shim layout: a husky major is when this needs re-checking.
  err ".husky/_/h no longer derives the real hook's path from \$0."
  echo "       Both guards compute their own location from \$0 on the premise that husky"
  echo "       resolves \$(dirname \$(dirname \$0))/<hook>. If husky now resolves by CWD, they"
  echo "       compare the wrong things. Re-read node_modules/husky/index.js, re-verify the"
  echo "       guards, then update this check."
fi

# Skipped on a single-worktree checkout, so a fresh CI clone is not asked for the fix.
mapfile -t roots < <(git -C "$ROOT" worktree list --porcelain 2>/dev/null | awk '/^worktree /{print substr($0,10)}')
if ((${#roots[@]} > 1)); then
  if [[ $(git -C "$ROOT" config --get extensions.worktreeConfig 2>/dev/null || true) != "true" ]]; then
    err "other worktrees exist but extensions.worktreeConfig is not enabled."
    echo "       Without it there is one shared core.hooksPath for every checkout, and it must"
    echo "       stay relative — which is what lets git resolve it against the wrong CWD."
    echo "       Fix: git config extensions.worktreeConfig true, then re-run"
    echo "            pnpm run worktree:init in each checkout."
  else
    wt_hp=$(git -C "$ROOT" config --worktree --get core.hooksPath 2>/dev/null || true)
    if [[ $wt_hp != /* ]]; then
      err "this checkout has no absolute per-worktree core.hooksPath (got '${wt_hp:-<unset>}')."
      echo "       A relative value is resolved against the pushing process's CWD, so it can"
      echo "       land in another checkout. Fix: pnpm run worktree:init"
    fi
  fi
fi

# `core.bare` migrates into the shared config under `worktreeConfig` and fails every checkout.
# A missing pin is a warning, not a failure: a healthy checkout may not be pinned yet.
if [[ $(git -C "$ROOT" rev-parse --is-inside-work-tree 2>/dev/null || echo false) != "true" ]]; then
  err "this checkout does not resolve as a work tree — core.bare is true for it."
  echo "       Everything built on 'git rev-parse --show-toplevel' is broken right now,"
  echo "       in EVERY checkout sharing this repository, not only this one."
  echo "       Fix: git config --worktree core.bare false"
  echo "       Then: pnpm run worktree:init  (pins it so the migration cannot bite again)"
elif [[ $(git -C "$ROOT" config --get extensions.worktreeConfig 2>/dev/null || true) == "true" ]]; then
  if [[ $(git -C "$ROOT" config --worktree --get core.bare 2>/dev/null || true) != "false" ]]; then
    echo "WARN: this checkout has no per-worktree core.bare pin."
    echo "      It works today, but git may migrate core.bare into the shared config at any"
    echo "      time and every checkout would then stop resolving as a work tree."
    echo "      Immunise: pnpm run worktree:init"
  fi
fi

if ((ERRORS > 0)); then
  echo ""
  echo "FAIL: $ERRORS hook-resolution invariant(s) broken."
  echo "Background: docs/multi-agent-workflow.md#which-hook-actually-runs"
  exit 1
fi

echo "OK: $CHECKED hook(s) guard their own resolution, and git resolves hooks inside this checkout."
