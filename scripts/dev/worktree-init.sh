#!/usr/bin/env bash
# pnpm run worktree:init [-- --fix-store]: make a git worktree usable (deps, git hooks, built
# packages). Idempotent; worktree:new runs it, and .husky/post-checkout in the background. It
# writes ~/.cache/prequel/worktree-init/<name>.status and hook-stats rows. Exits 0 usable;
# 1 install failed or another runtime's tree; 3 hooks; 5 no node_modules; 6 build; 7 lock wait.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Overridable for testing; defaults to the real cgroup v2 path.
CGROUP_ROOT="${WORKTREE_INIT_CGROUP_ROOT:-/sys/fs/cgroup}"

read_cgroup() {
  local f="$CGROUP_ROOT/$1"
  [ -r "$f" ] && cat "$f" || true
}
# shellcheck source=scripts/lib/worktree.sh
. "$SCRIPT_DIR/../lib/worktree.sh"
# Before wt_init: a tree whose gitdir belongs to the other runtime fails far from the cause.
if foreign="$(wt_foreign_gitdir)"; then
  echo "worktree-init: ${foreign%%$'\t'*} records its gitdir as ${foreign#*$'\t'}, which does not exist in this runtime." >&2
  echo "  It was created from the other runtime (the Windows host or the dev container share one .git)." >&2
  echo "  Git here reads it as prunable: do not run 'git worktree prune' from this runtime." >&2
  echo "  Work in it from the runtime that created it, or create one here with 'pnpm run worktree:new <slug>'." >&2
  exit 1
fi
wt_init
cd "$WT_ROOT" || exit 1

FIX_STORE=0
QUIET=0
for arg in "$@"; do
  case "$arg" in
    --fix-store) FIX_STORE=1 ;;
    --quiet) QUIET=1 ;;
    *) echo "worktree-init: unknown option '$arg'" >&2; exit 2 ;;
  esac
done

if [ -t 1 ]; then
  GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; DIM='\033[2m'; NC='\033[0m'
else
  GREEN=''; YELLOW=''; CYAN=''; DIM=''; NC=''
fi

say() { [ "$QUIET" -eq 1 ] || echo -e "$@"; }
DID=()

STATE_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/prequel/worktree-init"
mkdir -p "$STATE_DIR" 2>/dev/null || true
STATUS_FILE="$STATE_DIR/$WT_NAME.status"
# shellcheck source=scripts/lib/hook-stats.sh
. "$SCRIPT_DIR/../lib/hook-stats.sh"
RUN_ID="$(printf '%s%s' "$$" "$SECONDS$RANDOM" | md5sum | cut -c1-8)"
RUN_T0=$SECONDS
STEP=''
STEP_T0=$SECONDS
ROWS=''
INSTALL_LOG=''
BUILD_LOG=''
HOLDS_LOCK=0

step() {
  if [ -n "$STEP" ]; then
    ROWS+="$(hook_stats_row worktree-init 1 "$RUN_ID" "$STEP" "$(( SECONDS - STEP_T0 ))" "${2:-pass}")"$'\n'
  fi
  STEP="$1"
  STEP_T0=$SECONDS
  [ -z "$STEP" ] || [ "$HOLDS_LOCK" -eq 0 ] || printf 'running %s\n' "$STEP" >"$STATUS_FILE" 2>/dev/null
  return 0
}

# Every exit comes through here, so the status file and stats rows record how the run ended.
finish() {
  local code=$? failed="$STEP" outcome=pass
  [ "$code" -eq 0 ] || outcome=fail
  step '' "$outcome"
  rm -f "$INSTALL_LOG" "$BUILD_LOG"
  if [ "$HOLDS_LOCK" -eq 1 ]; then
    if [ "$code" -eq 0 ]; then
      echo ok >"$STATUS_FILE" 2>/dev/null
    else
      printf 'failed %s (exit %s)\n' "${failed:-start}" "$code" >"$STATUS_FILE" 2>/dev/null
    fi
  fi
  {
    printf '%s' "$ROWS"
    hook_stats_row worktree-init 1 "$RUN_ID" _total "$(( SECONDS - RUN_T0 ))" "$outcome" \
      "\"worktree\":\"$WT_NAME\""
  } | hook_stats_append
  return 0
}
trap finish EXIT

# Serialises runs in one worktree, which would race on `pnpm install`; the wait is bounded.
step lock
LOCK="$STATE_DIR/$(printf '%s' "$WT_ROOT" | md5sum | cut -c1-12).lock"
exec 9>"$LOCK"
if ! flock -n 9; then
  say "${YELLOW}worktree:init already running for this worktree — waiting…${NC}"
  if ! flock -w "${WORKTREE_INIT_LOCK_WAIT_S:-900}" 9; then
    say "  ${YELLOW}!${NC} another worktree:init has held this worktree for ${WORKTREE_INIT_LOCK_WAIT_S:-900}s."
    say "    ${DIM}Its step is in $STATUS_FILE; find it with: pgrep -af worktree-init${NC}"
    exit 7
  fi
fi
HOLDS_LOCK=1

say "${CYAN}worktree:init${NC} $(wt_label "$WT_ROOT")"

# 1. The pnpm store: pnpm hardlinks only within a filesystem, so there is one store per device.
step store
WANT="$(wt_store_dir "$WT_ROOT")"
mkdir -p "$WANT" 2>/dev/null || true

# Forced for this run, so a fresh worktree installs with hardlinks whatever the global config.
export pnpm_config_store_dir="$WANT" npm_config_store_dir="$WANT"

# `_wt_dev_of`, not `stat`: `pnpm store path` names a versioned directory that may not exist.
STORE_DEV="$(_wt_dev_of "$WANT")"
REPO_DEV="$(_wt_dev_of "$WT_ROOT")"
if [ "$STORE_DEV" != "$REPO_DEV" ]; then
  say "  ${YELLOW}!${NC} the store chosen for this tree is on another filesystem."
  say "    ${DIM}store $WANT (dev $STORE_DEV) vs this worktree (dev $REPO_DEV) — pnpm"
  say "    cannot hardlink across devices, so node_modules here is a full copy.${NC}"
  say "    This is wt_store_dir in scripts/lib/worktree.sh choosing wrongly; please report it."
fi

# A bare `pnpm install` in the main checkout uses the global config, so offer to fix it.
CONFIGURED="$(pnpm config get store-dir 2>/dev/null || true)"
case "$CONFIGURED" in
  "$WANT" | "$WANT"/*) ;;
  "" | undefined | null) ;;
  *)
    if [ "$FIX_STORE" -eq 1 ]; then
      if pnpm config set store-dir "$WANT" >/dev/null 2>&1; then
        say "  ${GREEN}✓${NC} global pnpm store-dir repointed to $WANT"
        DID+=("repointed pnpm store")
      else
        say "  ${YELLOW}!${NC} could not set store-dir; leaving as is"
      fi
    else
      say "  ${DIM}note: global pnpm store-dir is $CONFIGURED; this run used $WANT.${NC}"
      say "    ${DIM}Repoint it with:  pnpm run worktree:init -- --fix-store${NC}"
    fi
    ;;
esac

# 2. Dependencies. Not --ignore-scripts: husky's `prepare` creates the hooks. Only EACCES, which
# the 9p mount raises spuriously on pnpm's rename, is retried, and every retry is announced.
step deps
INSTALL_ATTEMPTS=3

# Fresh means every workspace has node_modules, not only the root: an interrupted install leaves
# the root complete and workspaces empty. The list comes from pnpm-workspace.yaml.
workspace_dirs() {
  node scripts/lib/workspace-roots.mjs 2>/dev/null || true
}

# The first workspace with a package.json and no node_modules, by stat (`pnpm -r exec` is slow).
first_unprovisioned_workspace() {
  local dir
  for dir in $(workspace_dirs); do
    [ -f "$dir/package.json" ] || continue
    [ -d "$dir/node_modules" ] && continue
    printf '%s\n' "$dir"
    return 0
  done
}

UNPROVISIONED_WS="$(first_unprovisioned_workspace)"
if [ ! -f node_modules/.modules.yaml ] || [ pnpm-lock.yaml -nt node_modules/.modules.yaml ] \
  || [ -n "$UNPROVISIONED_WS" ]; then
  # Announced, not silently repaired: a tree that needed it says something about its install.
  if [ -n "$UNPROVISIONED_WS" ] && [ -f node_modules/.modules.yaml ]; then
    say "  ${YELLOW}!${NC} ${UNPROVISIONED_WS}/node_modules is missing while the root store looks complete"
    say "    ${DIM}an interrupted install leaves exactly this shape; reinstalling${NC}"
  fi
  say "  ${CYAN}…${NC} pnpm install (first run in this worktree is slow — a full copy unless"
  say "    ${DIM}the store shares a filesystem with the repo; see step 1)${NC}"
  INSTALL_LOG="$(mktemp)"
  install_ok=0
  attempt=0
  while [ "$attempt" -lt "$INSTALL_ATTEMPTS" ]; do
    attempt=$((attempt + 1))
    # Bounded, so a hung install ends as a named failure; tee keeps pnpm's output for the match.
    timeout "${WORKTREE_INIT_INSTALL_TIMEOUT_S:-900}" pnpm install --frozen-lockfile 2>&1 | tee "$INSTALL_LOG"
    EXIT_CODE=${PIPESTATUS[0]}
    if [ "$EXIT_CODE" -eq 124 ]; then
      say "  ${YELLOW}!${NC} pnpm install ran past ${WORKTREE_INIT_INSTALL_TIMEOUT_S:-900}s and was stopped"
      break
    fi
    if [ "$EXIT_CODE" -eq 0 ]; then
      install_ok=1
      break
    fi
    grep -q 'ERR_PNPM_EACCES' "$INSTALL_LOG" || break
    if [ "$attempt" -lt "$INSTALL_ATTEMPTS" ]; then
      say "  ${YELLOW}!${NC} pnpm install hit ERR_PNPM_EACCES (attempt ${attempt}/${INSTALL_ATTEMPTS}) — retrying"
      say "    ${DIM}a 9p rename race, not a permissions problem${NC}"
    fi
  done
  if [ "$install_ok" -eq 1 ] && [ "$attempt" -gt 1 ]; then
    DID+=("installed dependencies (${attempt} attempts — ERR_PNPM_EACCES)")
  elif [ "$install_ok" -eq 1 ]; then
    DID+=("installed dependencies")
  else
    if [ "$EXIT_CODE" = 137 ]; then
      limit="$(read_cgroup memory.max)"
      current="$(read_cgroup memory.current)"
      say "  ${YELLOW}!${NC} pnpm install was killed by the OOM killer (exit 137)"
      if [ -n "$limit" ] && [ -n "$current" ]; then
        say "  ${YELLOW}!${NC} cgroup memory: ${current} bytes used of ${limit} bytes ceiling"
        say "    ${DIM}The cgroup ceiling is the real limit. free(1) reports the *host* memory and will disagree.${NC}"
      fi
      say "  ${YELLOW}!${NC} Action: idle worktrees hold the ceiling down. List them with git worktree list;"
      say "    ${DIM}  remove merged branches to free memory, then retry.${NC}"
      exit 1
    fi
    say "  ${YELLOW}!${NC} pnpm install failed after ${attempt} attempt(s) — fix that before anything else"
    exit 1
  fi
else
  say "  ${GREEN}✓${NC} node_modules up to date with pnpm-lock.yaml"
fi
# An install that leaves no node_modules fails here, not later in a tree that cannot run.
[ -d node_modules ] || { say "  ${YELLOW}!${NC} node_modules missing after install"; exit 5; }

# 3. Git hooks: absent (.husky/_ is gitignored) or another checkout's, since the shared relative
# core.hooksPath resolves against git's cwd. An absolute per-worktree value fixes both.
step hooks
if [ ! -x .husky/_/pre-commit ]; then
  pnpm exec husky >/dev/null 2>&1 && DID+=("installed git hooks")
fi
[ -x .husky/_/pre-commit ] || { say "  ${YELLOW}!${NC} git hooks could not be installed (pnpm exec husky failed or .husky/_ absent)"; exit 3; }

# Parallel checkout for every `git worktree add`; a value someone chose is left alone.
[ -n "$(git config --get checkout.workers || true)" ] ||
  { git config checkout.workers 0 && DID+=("enabled parallel checkout"); }

if [ "$(git config --get extensions.worktreeConfig || true)" != "true" ]; then
  if [ -n "$(git config --get core.worktree || true)" ]; then
    say "  ${YELLOW}!${NC} core.worktree is set in the shared config — not enabling"
    say "    ${DIM}extensions.worktreeConfig, which would apply it to every worktree. Move it"
    say "    to the main worktree's own config first; see git help worktree.${NC}"
  else
    git config extensions.worktreeConfig true && DID+=("enabled extensions.worktreeConfig")
  fi
fi
if [ "$(git config --get extensions.worktreeConfig || true)" = "true" ]; then
  case "$(git config --worktree --get core.hooksPath 2>/dev/null || true)" in
    "$WT_ROOT/.husky/_") ;;
    *) git config --worktree core.hooksPath "$WT_ROOT/.husky/_" &&
      DID+=("pinned core.hooksPath to this worktree") ;;
  esac

  # Pin core.bare=false per worktree: enabling the extension moves `bare = true` into the shared
  # config, and without this every checkout fails with 'must be run in a work tree'.
  case "$(git config --worktree --get core.bare 2>/dev/null || true)" in
    false) ;;
    *) git config --worktree core.bare false &&
      DID+=("pinned core.bare=false to this worktree") ;;
  esac
fi

# What git would actually run: `rev-parse --git-path` is the lookup find_hook() performs.
HOOK_PATH="$(git rev-parse --git-path hooks/pre-commit 2>/dev/null || true)"
case "$HOOK_PATH" in
  /*) ;;
  *) HOOK_PATH="$WT_ROOT/$HOOK_PATH" ;;
esac
HOOK_DIR="$(cd "$(dirname "$HOOK_PATH")" 2>/dev/null && pwd -P || true)"
if [ ! -x .husky/_/pre-commit ]; then
  say "  ${YELLOW}!${NC} git hooks missing — commits here would run no checks at all"
  exit 3
elif [ "$HOOK_DIR" != "$WT_ROOT/.husky/_" ]; then
  say "  ${YELLOW}!${NC} git hooks resolve to ${HOOK_DIR:-nowhere}, not $WT_ROOT/.husky/_"
  say "    ${DIM}Commits and pushes here would run another checkout's hook scripts against"
  say "    these files. Fix: git config --worktree core.hooksPath $WT_ROOT/.husky/_${NC}"
  exit 3
else
  say "  ${GREEN}✓${NC} git hooks active, and resolving to this worktree"
fi

# 4. Built packages: workers resolve @workers/* to ./dist, and turbo's shared cache restores them.
step build
BUILT="$(jq -r '.builtPackages[]?.name' config/product-topology.json 2>/dev/null | sed 's/^/--filter=/' | tr '\n' ' ')"
if [ -n "${BUILT// /}" ]; then
  TURBO=node_modules/.bin/turbo
  [ -x "$TURBO" ] || TURBO='npx turbo'
  BUILD_LOG="$(mktemp)"
  # shellcheck disable=SC2086
  if $TURBO run build $BUILT >"$BUILD_LOG" 2>&1; then
    say "  ${GREEN}✓${NC} built packages present ($(jq -r '.builtPackages | length' config/product-topology.json))"
  else
    say "  ${YELLOW}!${NC} package build failed — typecheck and the oracles fail until it passes. Its last lines:"
    [ "$QUIET" -eq 1 ] || tail -n 25 "$BUILD_LOG"
    say "    ${DIM}Re-run it with: pnpm exec turbo run build $BUILT${NC}"
    exit 6
  fi
fi

# 5. Dev ports, on every slot's lane (base + 1000 × slot): a report that never fails the init.
step ports
wt_port_pids
mapfile -t BASE_PORTS < <(jq -r '(.ports.workers + .ports.vite)[]?' config/product-topology.json 2>/dev/null)
read -r MAX_SLOTS SLOT_STRIDE < <(
  node --input-type=module -e \
    'import {MAX_SLOTS, SLOT_STRIDE} from "./scripts/lib/dev-ports.mjs"; console.log(MAX_SLOTS, SLOT_STRIDE);' \
    2>/dev/null || echo "3 1000"
)
ALL_PORTS=()
for base in "${BASE_PORTS[@]:-}"; do
  for slot in $(seq 0 $((MAX_SLOTS - 1))); do ALL_PORTS+=($((base + slot * SLOT_STRIDE))); done
done
HOLDER=""
for p in "${ALL_PORTS[@]:-}"; do
  for pid in ${PORT_PIDS[$p]:-}; do
    owner="$(wt_owner_of_path "$(readlink "/proc/$pid/cwd" 2>/dev/null)")"
    [ -n "$owner" ] && { HOLDER="$(wt_label "$owner")"; break 2; }
  done
done
if [ -n "$HOLDER" ]; then
  say "  ${DIM}dev ports currently held by $HOLDER${NC}"
else
  say "  ${DIM}dev ports free${NC}"
fi

if [ ${#DID[@]} -gt 0 ]; then
  say ""
  say "${GREEN}worktree ready${NC} — $(printf '%s, ' "${DID[@]}" | sed 's/, $//')"
else
  say "${GREEN}worktree already provisioned${NC}"
fi
