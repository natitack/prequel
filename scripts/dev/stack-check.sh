#!/usr/bin/env bash
#
# Is the local dev stack working? Read-only; exits 0 when no stack is running.
# Not an oracle: it probes live processes, so no gate runs it. Its exit 0 with nothing
# up is load-bearing: an agent calls `run_oracle` over MCP with no stack, and a non-zero
# exit would read as a failing oracle. `--require full` asks for the strict answer.
#

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$(dirname "$SCRIPT_DIR")")"
TOPOLOGY="$REPO_ROOT/config/product-topology.json"

# shellcheck source=lib/health.sh
. "$SCRIPT_DIR/../lib/health.sh"

# $'...' holds real escape bytes: printf expands no escapes in a %s argument.
if [ -t 1 ]; then
  GREEN=$'\033[0;32m'; RED=$'\033[0;31m'; YELLOW=$'\033[1;33m'
  CYAN=$'\033[0;36m'; DIM=$'\033[2m'; NC=$'\033[0m'
else
  GREEN=''; RED=''; YELLOW=''; CYAN=''; DIM=''; NC=''
fi

REQUIRE=""
JSON=0
while [ $# -gt 0 ]; do
  case "$1" in
    # pnpm forwards the `--` of `pnpm run stack:check -- --json`; skip it.
    --) shift ;;
    --require) REQUIRE="${2:-}"; shift 2 ;;
    --json) JSON=1; shift ;;
    *) echo "stack-check: unknown argument '$1'" >&2; exit 2 ;;
  esac
done
case "$REQUIRE" in
  ''|full) ;;
  *) echo "stack-check: --require must be full (got '$REQUIRE')" >&2; exit 2 ;;
esac

if [ ! -f "$TOPOLOGY" ]; then
  echo "stack-check: $TOPOLOGY not found — run pnpm run gen:topology" >&2
  exit 2
fi

# Which lane to probe: DEV_PORT_OFFSET, else the slot this worktree leases (none is slot 0).
# The lease must outlive startup, or this probes slot 0 while a slot 1 stack runs.
OFFSET="${DEV_PORT_OFFSET:-}"
if [ -z "$OFFSET" ]; then
  # Two steps, not a pipeline: under pipefail, a missing lease made jq print a second "0".
  slot_json="$(node "$SCRIPT_DIR/dev-slot.mjs" current --json 2>/dev/null || true)"
  OFFSET="$(printf '%s' "$slot_json" | jq -r 'if type == "object" then (.offset // 0) else 0 end' 2>/dev/null || true)"
fi
case "$OFFSET" in
  ''|*[!0-9]*) OFFSET=0 ;;
esac
SLOT=$(( OFFSET / 1000 ))

shift_port() { echo $(( $1 + OFFSET )); }

results=()   # name|port|kind|state|detail
running=0
broken=0
missing=0

record() { results+=("$1|$2|$3|$4|$5"); }

# api-gateway's /health aggregates every backend binding, and an unstarted one answers 503.
# Probe only the workers that listen, so the aggregate judges the running stack.
NOT_RUNNING=()
while IFS=$'\t' read -r dir base_port; do
  [ -n "${dir:-}" ] || continue
  port_listening "$(shift_port "$base_port")" || NOT_RUNNING+=("$dir")
done < <(jq -r '.workers[] | select(.isSpa | not) | select(.devPort) | [.dir, .devPort] | @tsv' "$TOPOLOGY")
SKIP="$(printf '%s\n' "${NOT_RUNNING[@]:-}" | jq -R . | jq -cs 'map(select(. != ""))')"

while IFS=$'\t' read -r dir base_port; do
  [ -n "${dir:-}" ] || continue
  port="$(shift_port "$base_port")"
  if ! port_listening "$port"; then
    record "$dir" "$port" worker not-started ''
    missing=$((missing + 1))
    continue
  fi
  if body="$(probe_worker_health "$port" "$SKIP")"; then
    record "$dir" "$port" worker ok ''
    running=$((running + 1))
  else
    record "$dir" "$port" worker unhealthy "$(printf '%s' "$body" | head -c 200)"
    broken=$((broken + 1))
  fi
done < <(jq -r '.workers[] | select(.isSpa | not) | select(.devPort) | [.dir, .devPort] | @tsv' "$TOPOLOGY")

while IFS=$'\t' read -r dir name base_port base_vite; do
  [ -n "${dir:-}" ] || continue
  port="$(shift_port "$base_port")"
  vite="$(shift_port "$base_vite")"
  if ! port_listening "$port"; then
    record "$dir" "$port" spa not-started ''
    missing=$((missing + 1))
    continue
  fi
  if ctype="$(probe_spa "$port")"; then
    if port_listening "$vite"; then
      record "$dir" "$port" spa ok "vite :$vite"
      running=$((running + 1))
    else
      # Without Vite the worker still serves dist/, so this warns about edits, not a broken stack.
      record "$dir" "$port" spa ok-no-vite "vite :$vite not listening — edits will not hot-reload"
      running=$((running + 1))
    fi
  else
    record "$dir" "$port" spa unhealthy "GET / content-type '${ctype:-none}'; /api/health did not reach the gateway"
    broken=$((broken + 1))
  fi
done < <(jq -r '.spaWorkers[] | [.dir, .name, .devPort, .vitePort] | @tsv' "$TOPOLOGY")

# One port for every slot: never shifted, reported from whichever slot asks, not a target.
fd_json="$(node "$SCRIPT_DIR/front-door.mjs" status --json 2>/dev/null || true)"
FD_PORT="$(printf '%s' "$fd_json" | jq -r '.port // empty' 2>/dev/null || true)"
FD_STATE="$(printf '%s' "$fd_json" | jq -r '.state // empty' 2>/dev/null || true)"
case "$FD_PORT" in ''|*[!0-9]*) FD_PORT=0 ;; esac
[ -n "$FD_STATE" ] || FD_STATE=unknown

total=$(( running + broken + missing ))

if [ "$JSON" = "1" ]; then
  {
    printf '{"slot":%s,"offset":%s,"running":%s,"broken":%s,"notStarted":%s,"frontDoor":{"port":%s,"state":"%s"},"targets":[' \
      "$SLOT" "$OFFSET" "$running" "$broken" "$missing" "$FD_PORT" "$FD_STATE"
    sep=''
    for r in "${results[@]}"; do
      IFS='|' read -r n p k s d <<<"$r"
      printf '%s{"name":"%s","port":%s,"kind":"%s","state":"%s","detail":%s}' \
        "$sep" "$n" "$p" "$k" "$s" "$(jq -Rn --arg d "$d" '$d')"
      sep=','
    done
    printf ']}\n'
  }
else
  echo ""
  echo -e "${CYAN}Local stack${NC} — slot ${SLOT} (ports base+${OFFSET})"
  echo ""
  for r in "${results[@]}"; do
    IFS='|' read -r n p k s d <<<"$r"
    case "$s" in
      ok)          printf "  ${GREEN}✓${NC}  %-26s :%-5s %s\n" "$n" "$p" "${DIM}${d}${NC}" ;;
      ok-no-vite)  printf "  ${YELLOW}~${NC}  %-26s :%-5s %s\n" "$n" "$p" "${YELLOW}${d}${NC}" ;;
      unhealthy)   printf "  ${RED}✗${NC}  %-26s :%-5s %s\n" "$n" "$p" "${RED}${d}${NC}" ;;
      not-started) printf "  ${DIM}-  %-26s :%-5s not started${NC}\n" "$n" "$p" ;;
    esac
  done
  SLOT_LABEL=""
  [ "${SLOT:-0}" -gt 0 ] 2>/dev/null && SLOT_LABEL=".s${SLOT}"
  case "$FD_STATE" in
    running) printf "  ${GREEN}✓${NC}  %-26s :%-5s %s\n" "front door" "$FD_PORT" "${DIM}every slot — <product>${SLOT_LABEL}.localhost:${FD_PORT}${NC}" ;;
    foreign) printf "  ${YELLOW}~${NC}  %-26s :%-5s %s\n" "front door" "$FD_PORT" "${YELLOW}held by something that is not the front door${NC}" ;;
    *)       printf "  ${DIM}-  %-26s :%-5s not running${NC}\n" "front door" "$FD_PORT" ;;
  esac
  echo ""
fi

if [ "$running" -eq 0 ] && [ "$broken" -eq 0 ]; then
  [ "$JSON" = "1" ] || echo -e "  ${DIM}no dev stack detected on slot ${SLOT} — start one with: pnpm run dev${NC}"
  [ -n "$REQUIRE" ] && exit 1
  exit 0
fi

if [ "$broken" -gt 0 ]; then
  [ "$JSON" = "1" ] || echo -e "  ${RED}${broken} of ${total} target(s) are listening but not working.${NC} Logs: .dev-logs/"
  exit 1
fi

if [ -n "$REQUIRE" ] && [ "$missing" -gt 0 ]; then
  [ "$JSON" = "1" ] || echo -e "  ${RED}--require full: ${missing} target(s) not started.${NC}"
  exit 1
fi

if [ "$JSON" != "1" ]; then
  # A parameter-expansion test would take "0" as set, so the count is compared instead.
  if [ "$missing" -gt 0 ]; then
    echo -e "  ${GREEN}${running} target(s) healthy${NC}${DIM}, ${missing} not started${NC}"
  else
    echo -e "  ${GREEN}${running} target(s) healthy${NC}"
  fi
fi
exit 0
