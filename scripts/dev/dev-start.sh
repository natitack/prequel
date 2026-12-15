#!/bin/bash
# Starts the workers in service-binding tier order, gating each tier on health before the next.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$(dirname "$SCRIPT_DIR")")"
LOG_DIR="$REPO_ROOT/.dev-logs"
TOPOLOGY="$REPO_ROOT/config/product-topology.json"

# Health assertions shared with `stack:check`, so "this worker is up" has one definition.
# shellcheck source=lib/health.sh
. "$SCRIPT_DIR/../lib/health.sh"

LOG_FILES=()

# `--mode full` is the only mode: every worker in the topology starts.
MODE="full"
PRINT_STACK=0
while [[ $# -gt 0 ]]; do
  case $1 in
    --mode) MODE="$2"; shift 2 ;;
    --print-stack) PRINT_STACK=1; shift ;;
    --) shift ;;
    *) echo "Unknown option: $1"; exit 1 ;;
  esac
done

if [ -t 1 ]; then
  GREEN='\033[0;32m'
  YELLOW='\033[1;33m'
  RED='\033[0;31m'
  CYAN='\033[0;36m'
  DIM='\033[2m'
  BOLD='\033[1m'
  NC='\033[0m'
else
  GREEN=''; YELLOW=''; RED=''; CYAN=''; DIM=''; BOLD=''; NC=''
fi

if [ "$MODE" != "full" ]; then
  echo -e "${RED}✗ --mode must be full (got '${MODE}')${NC}"
  exit 1
fi
mapfile -t STACK < <(jq -r '.workers[].dir' "$TOPOLOGY")
if [ "$PRINT_STACK" = "1" ]; then
  printf '%s\n' "${STACK[@]}"
  exit 0
fi

declare -A IN_STACK=()
for dir in "${STACK[@]}"; do IN_STACK[$dir]=1; done
in_stack() { [ -n "${IN_STACK[$1]:-}" ]; }
STACK_JSON="$(printf '%s\n' "${STACK[@]}" | jq -R . | jq -cs .)"

PIDS=()

on_signal() {
  trap - EXIT SIGINT SIGTERM
  echo ""
  echo -e "${YELLOW}Shutting down...${NC}"
  bash "$SCRIPT_DIR/dev-kill.sh"
  exit 0
}

# An errexit abort raises no signal, so a trap on SIGINT and SIGTERM alone misses it.
on_exit() {
  local status=$?
  trap - EXIT SIGINT SIGTERM
  [ "$status" -eq 0 ] && exit 0
  echo ""
  echo -e "${RED}Startup failed (exit ${status}) — stopping what had already started.${NC}"
  bash "$SCRIPT_DIR/dev-kill.sh"
  exit "$status"
}

trap on_signal SIGINT SIGTERM
trap on_exit EXIT

gate_record() {
  [ -n "${DEV_GATE_LOG:-}" ] || return 0
  printf '%s,%s,%s,%s,%s\n' "$1" "$2" "$3" "$4" "$5" >> "$DEV_GATE_LOG"
}

# Gates a backend on `/health` reporting healthy; the assertion is in the shared health library.
wait_for_port() {
  local port=$1
  local name=$2
  local timeout=${3:-45}
  local skip=${4:-}
  local start=$SECONDS
  local elapsed=0
  local body=''

  while [ $elapsed -lt $timeout ]; do
    if port_listening "$port"; then
      if body="$(probe_worker_health "$port" "$skip")"; then
        echo -e "  ${GREEN}✓${NC} ${name} ready on :${port} ${DIM}($((SECONDS - start))s/${timeout}s)${NC}"
        gate_record "$name" "$port" "$((SECONDS - start))" "$timeout" ok
        return 0
      fi
    fi
    sleep 2
    elapsed=$((SECONDS - start))
  done

  if port_listening "$port"; then
    echo -e "  ${RED}✗${NC} ${name} on :${port} is listening but not HEALTHY after ${elapsed}s"
    if [ -n "$body" ]; then
      echo -e "    ${DIM}$(printf '%s' "$body" | head -c 300)${NC}"
    else
      # No body at all means envValidator, which logs the missing names and withholds them.
      echo -e "    ${DIM}no health body — if this is 'Service misconfigured', the missing"
      echo -e "    variable names are in ${LOG_DIR}/ (envValidator logs them, and"
      echo -e "    deliberately withholds them from the response)${NC}"
    fi
    # Every exit records its gate, so an unhealthy worker still shows in `DEV_GATE_LOG`.
    gate_record "$name" "$port" "$elapsed" "$timeout" unhealthy
    return 1
  fi

  echo -e "  ${RED}✗${NC} ${name} on :${port} did not start within ${timeout}s"
  gate_record "$name" "$port" "$elapsed" "$timeout" timeout
  return 1
}

# Gates a SPA host with `probe_spa`, since a SPA's `/health` answers while proving nothing.
wait_for_spa() {
  local port=$1
  local name=$2
  local timeout=${3:-45}
  local start=$SECONDS
  local elapsed=0
  local ctype=''

  while [ $elapsed -lt $timeout ]; do
    if port_listening "$port"; then
      if ctype="$(probe_spa "$port")"; then
        echo -e "  ${GREEN}✓${NC} ${name} serving on :${port} (and /api reaches the gateway) ${DIM}($((SECONDS - start))s/${timeout}s)${NC}"
        gate_record "$name" "$port" "$((SECONDS - start))" "$timeout" ok
        return 0
      fi
    fi
    sleep 2
    elapsed=$((SECONDS - start))
  done

  if port_listening "$port"; then
    echo -e "  ${RED}✗${NC} ${name} on :${port} is listening but not serving the app"
    if [ -n "$ctype" ]; then
      echo -e "    ${DIM}GET / returned content-type '${ctype}'; /api/health did not reach the gateway${NC}"
    else
      echo -e "    ${DIM}GET / did not respond — check ${LOG_DIR}/${NC}"
    fi
    gate_record "$name" "$port" "$elapsed" "$timeout" unhealthy
    return 1
  fi

  echo -e "  ${RED}✗${NC} ${name} on :${port} did not start within ${timeout}s"
  gate_record "$name" "$port" "$elapsed" "$timeout" timeout
  return 1
}

wait_for_listen() {
  local port=$1
  local name=$2
  local timeout=${3:-30}
  local start=$SECONDS
  local elapsed=0

  while [ $elapsed -lt $timeout ]; do
    if ss -tlnp 2>/dev/null | grep -q ":${port} " ; then
      echo -e "  ${GREEN}✓${NC} ${name} listening on :${port} ${DIM}($((SECONDS - start))s/${timeout}s)${NC}"
      gate_record "$name" "$port" "$((SECONDS - start))" "$timeout" ok
      return 0
    fi
    sleep 1
    elapsed=$((SECONDS - start))
  done

  echo -e "  ${RED}✗${NC} ${name} on :${port} did not start within ${timeout}s"
  gate_record "$name" "$port" "$elapsed" "$timeout" timeout
  return 1
}

start_worker() {
  local dir=$1
  local name=$2
  mkdir -p "$LOG_DIR"
  (cd "$REPO_ROOT/workers/$dir" && pnpm run dev) > "$LOG_DIR/${name}.log" 2>&1 </dev/null &
  PIDS+=($!)
  LOG_FILES+=("$LOG_DIR/${name}.log")
}

start_package() {
  local dir=$1
  local name=$2
  mkdir -p "$LOG_DIR"
  (cd "$REPO_ROOT/packages/$dir" && pnpm run dev) > "$LOG_DIR/${name}.log" 2>&1 </dev/null &
  PIDS+=($!)
  LOG_FILES+=("$LOG_DIR/${name}.log")
}

echo -e "${BOLD}prequel dev stack${NC}"
echo ""

# Refuses when another worktree holds this slot's lane, before dev-kill.sh kills anything.
# This worktree's own ports are fine: that is the restart case, and dev-kill.sh reclaims them.

. "$SCRIPT_DIR/../lib/worktree.sh"
wt_init

# The slot shifts every port by `DEV_PORT_OFFSET`, and gives this worktree its own registry.
# `--pid $$` keeps the lease alive: the acquiring subshell's pid would make it stale at once.
if ! SLOT_ENV="$(node "$SCRIPT_DIR/dev-slot.mjs" acquire --pid $$ --shell)"; then
  exit 1
fi
eval "$SLOT_ENV"
mkdir -p "$WRANGLER_REGISTRY_PATH"

shift_port() { echo $(( $1 + ${DEV_PORT_OFFSET:-0} )); }

# Gate deadlines are wall-clock and fatal under `set -e`, scaled by two factors that multiply:
# contention (a second stack) and storage (9p or virtiofs, where every read is a host round trip).

# `STORAGE_FACTOR` comes from the worst measured ratio and is not lowered: an over-long deadline
# costs only when something is already broken.
GATE_SCALE=1
GATE_WHY=()

if [ "${DEV_PORT_OFFSET:-0}" -gt 0 ]; then
  GATE_SCALE=$((GATE_SCALE * 2))
  GATE_WHY+=("slot ${DEV_SLOT} (x2)")
  echo -e "${CYAN}[slot ${DEV_SLOT}]${NC} ports shifted by +${DEV_PORT_OFFSET}"
fi

STORAGE_FACTOR=6
REPO_FS="$(findmnt -no FSTYPE -T "$REPO_ROOT" 2>/dev/null || stat -f -c %T "$REPO_ROOT" 2>/dev/null || echo unknown)"
case "$REPO_FS" in
  9p | *0x01021997* | virtiofs | cifs | smb3 | nfs | nfs4 | fuse.drvfs | fuse.sshfs)
    GATE_SCALE=$((GATE_SCALE * STORAGE_FACTOR))
    GATE_WHY+=("${REPO_FS} repo mount (x${STORAGE_FACTOR})")
    ;;
esac

if [ -n "${DEV_GATE_SCALE:-}" ]; then
  GATE_SCALE="$DEV_GATE_SCALE"
  GATE_WHY=("DEV_GATE_SCALE=${DEV_GATE_SCALE}")
fi

if [ "$GATE_SCALE" -ne 1 ]; then
  echo -e "${CYAN}[gates]${NC} health-gate timeouts x${GATE_SCALE} — $(IFS=', '; echo "${GATE_WHY[*]}")"
fi
scaled() { echo $(( $1 * GATE_SCALE )); }

if [ "${DEV_FORCE:-}" != "1" ]; then
  # Only the ports this stack binds: a reserved port counts by its `boundBy`, not by a guess.
  # A `vite-fallback` port is in scope when the SPA that would fall back onto it is running.
  mapfile -t PREFLIGHT_PORTS < <(
    jq -r --argjson dirs "$STACK_JSON" '
      [.spaWorkers[]? | select(.dir as $d | $dirs | index($d)) | .vitePort] as $vites
      | ([$vites[] | . + 1]) as $our_vite_fallbacks
      | [
          (.workers[]? | select(.dir as $d | $dirs | index($d)) | .devPort, .inspectorPort),
          $vites[],
          $our_vite_fallbacks[],
          (.ports.reserved[]?
            | .port as $p
            | select(
                (.boundBy == "vite-fallback" and ($our_vite_fallbacks | index($p)))
                or (.boundBy == "dev-stack")
              )
            | $p)
        ]
      | map(select(. != null)) | unique | .[]
    ' "$TOPOLOGY"
  )
  # Labels each port from the topology, reserved ones included, as the likeliest conflicts.
  declare -A PORT_LABEL=()
  while IFS=$'\t' read -r p label; do
    [ -n "${p:-}" ] && PORT_LABEL[$p]="$label"
  done < <(
    jq -r '
      (.workers[]? | select(.devPort) | [(.devPort|tostring), .dir] | @tsv),
      (.workers[]? | select(.inspectorPort) | [(.inspectorPort|tostring), (.dir + " inspector")] | @tsv),
      (.spaWorkers[]? | select(.vitePort) | [(.vitePort|tostring), (.name + " Vite")] | @tsv),
      (.ports.reserved[]? | [(.port|tostring), .label] | @tsv)
    ' "$TOPOLOGY"
  )

  CONFLICTS=()
  wt_port_pids
  for base in "${PREFLIGHT_PORTS[@]}"; do
    # Checks the port this slot binds: the base port would miss a conflict inside this lane.
    port="$(shift_port "$base")"
    for pid in ${PORT_PIDS[$port]:-}; do
      wt_owns_pid "$pid" && continue
      owner="$(wt_owner_of_path "$(readlink "/proc/$pid/cwd" 2>/dev/null)")"
      CONFLICTS+=("$port|$pid|$owner|$base")
    done
  done

  if [ ${#CONFLICTS[@]} -gt 0 ]; then
    echo -e "${RED}✗ Cannot start dev — these ports belong to another worktree.${NC}"
    echo ""
    for entry in "${CONFLICTS[@]}"; do
      IFS='|' read -r port pid owner base <<<"$entry"
      if [ -n "$owner" ]; then
        printf '    %-6s %-24s %s pid %s\n' \
          ":$port" "${PORT_LABEL[$base]:-}" "$(wt_label "$owner")" "$pid"
      else
        printf '    %-6s %-24s %s pid %s\n' \
          ":$port" "${PORT_LABEL[$base]:-}" "not a worktree of this repo —" "$pid"
      fi
    done
    echo ""
    echo "  This is slot ${DEV_SLOT} (ports base+${DEV_PORT_OFFSET}), and something else already"
    echo "  holds a port in that lane. Pick one:"
    echo ""
    for entry in "${CONFLICTS[@]}"; do
      IFS='|' read -r _p _pid owner _b <<<"$entry"
      [ -n "$owner" ] && { echo "    1. cd $owner && pnpm run dev:kill"; break; }
    done
    echo "    2. Take a different slot — DEV_SLOT=<n> pnpm run dev (see: pnpm run dev:slots)"
    echo "    3. Run tests instead — pnpm test uses vitest-plugin, which binds"
    echo "       127.0.0.1:0 and never collides with a dev stack."
    echo "    4. DEV_FORCE=1 pnpm run dev   (both stacks fight over the ports; not advised)"
    echo ""
    exit 1
  fi
fi

# Keeps this worktree's lease: without the flag, dev-kill.sh releases it and the slot shows free.
bash "$SCRIPT_DIR/dev-kill.sh" --keep-slot 2>/dev/null
echo ""

mkdir -p "$LOG_DIR"

# The front door is shared by every slot and never shifted; `ensure` starts it or finds one running.
node "$SCRIPT_DIR/front-door.mjs" ensure \
  || echo -e "${YELLOW}⚠ no front door — every product's /api answers 421 until it runs (node scripts/dev/front-door.mjs ensure)${NC}"
FRONT_DOOR_PORT="$(node "$SCRIPT_DIR/front-door.mjs" port)"
echo ""

node "$SCRIPT_DIR/deps-fresh.mjs" "$REPO_ROOT" || exit 1
echo ""

# Migrates every local D1 once, before any tier gate: a worker without its tables answers 500.
echo -e "${CYAN}[Pre-flight]${NC} Local D1 migrations..."
node "$SCRIPT_DIR/../db/migrate-local.mjs"
echo ""


echo -e "${CYAN}[Tier 0]${NC} Starting package watchers..."

# Starts every dist-emitting package; each watcher names `tsconfig.build.json`.
while IFS=$'\t' read -r pkg_dir pkg_name; do
  [ -n "${pkg_dir:-}" ] && start_package "$pkg_dir" "$pkg_dir"
done < <(jq -r '.builtPackages[] | [.dir, .name] | @tsv' "$TOPOLOGY")

sleep 3
echo -e "  ${GREEN}✓${NC} Packages watching"
echo ""


# Every backend the gateway binds, from the topology: the workers that are neither a SPA nor it.
echo -e "${CYAN}[Tier 1]${NC} Starting backend workers..."

mapfile -t BACKENDS < <(
  jq -r '.workers[] | select((.isSpa | not) and .dir != "api-gateway-worker") | [.dir, .devPort] | @tsv' \
    "$TOPOLOGY"
)
for row in "${BACKENDS[@]}"; do
  IFS=$'\t' read -r dir _port <<<"$row"
  start_worker "$dir" "$dir"
done
for row in "${BACKENDS[@]}"; do
  IFS=$'\t' read -r dir port <<<"$row"
  wait_for_port "$(shift_port "$port")" "$dir" "$(scaled 45)"
done

echo ""


echo -e "${CYAN}[Tier 2]${NC} Starting the gateway..."

start_worker "api-gateway-worker" "api-gateway"

# Each realm opens a D1 binding and a Better Auth instance, so the gate scales with realm count.
# `[]?` gives a topology without `authRealms` a plain boot budget, so it fails loudly here.
GATE_MIGRATE=15
REALM_DBS="$(jq -r '[.authRealms[]? | select(.bound.local)] | length' "$TOPOLOGY")"

GATEWAY_PORT="$(jq -r '.workers[] | select(.dir == "api-gateway-worker") | .devPort' "$TOPOLOGY")"
wait_for_port "$(shift_port "$GATEWAY_PORT")" "api-gateway-worker" \
  "$(scaled $(( 60 + REALM_DBS * GATE_MIGRATE )))"

echo ""


# A SPA's `[assets] directory` must exist or wrangler refuses to start, and `dist/` is gitignored.
# Filters by `dir`, not `workerName`: the two can differ, and turbo resolves `./workers/<dir>`.
NEED_BUILD=()
while read -r dir; do
  in_stack "$dir" || continue
  [ -f "$REPO_ROOT/workers/$dir/dist/index.html" ] || NEED_BUILD+=("--filter=./workers/$dir")
done < <(jq -r '.spaWorkers[].dir' "$TOPOLOGY")

if [ ${#NEED_BUILD[@]} -gt 0 ]; then
  echo -e "${CYAN}[Tier 3]${NC} Building ${#NEED_BUILD[@]} SPA bundle(s) — wrangler cannot serve a missing dist/..."
  if ! (cd "$REPO_ROOT" && npx turbo run build "${NEED_BUILD[@]}"); then
    echo -e "  ${RED}✗${NC} SPA build failed. Fix it, or run: pnpm run build"
    exit 1
  fi
  echo ""
fi

# Every SPA product in the stack, derived from the manifest.
while IFS=$'\t' read -r dir worker_name dev_port vite_port product_name; do
  in_stack "$dir" || continue
  echo -e "${CYAN}[Tier 3]${NC} Starting $dir + Vite..."
  start_worker "$dir" "$worker_name"
  # 75s, not 45s: each SPA starts on a busier box, so the last one is gated under the most load.
  wait_for_spa "$(shift_port "$dev_port")" "$dir" "$(scaled 75)"
  wait_for_listen "$(shift_port "$vite_port")" "$product_name Vite dev server" "$(scaled 30)"
done < <(
  jq -r '.spaWorkers[] | [.dir, .workerName, .devPort, .vitePort, .name] | @tsv' "$TOPOLOGY"
)

echo ""


echo -e "${GREEN}${BOLD}All workers started!${NC}"
echo ""
slot_label=""
[ "${DEV_SLOT:-0}" -gt 0 ] 2>/dev/null && slot_label=".s${DEV_SLOT}"
echo "  Products (through the front door on :${FRONT_DOOR_PORT}, shared by every slot):"
while IFS=$'\t' read -r dir product_name product_id; do
  in_stack "$dir" || continue
  printf '    %-22s http://%s%s.localhost:%s   (vite http://%s-vite%s.localhost:%s)\n' \
    "$product_name" "$product_id" "$slot_label" "$FRONT_DOOR_PORT" \
    "$product_id" "$slot_label" "$FRONT_DOOR_PORT"
done < <(jq -r '.spaWorkers[] | [.dir, .name, .productId] | @tsv' "$TOPOLOGY")
echo ""
echo "  Backend:"
while IFS=$'\t' read -r dir dev_port; do
  in_stack "$dir" || continue
  printf '    %-22s http://localhost:%s\n' "$dir" "$(shift_port "$dev_port")"
done < <(
  jq -r '.workers[] | select(.isSpa | not) | select(.devPort) | [.dir, .devPort] | @tsv' \
    "$TOPOLOGY"
)
echo ""
echo "  Logs: $LOG_DIR/"
echo "  Stop: Ctrl+C or pnpm run dev:kill"
echo ""

if [ ${#LOG_FILES[@]} -gt 0 ]; then
  tail -f "${LOG_FILES[@]}" 2>/dev/null &
  PIDS+=($!)
fi

# Waits on every background process; Ctrl+C stops them all.
wait
