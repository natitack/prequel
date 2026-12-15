#!/bin/bash
#
# Waits for a health endpoint to turn healthy, and reports why not. Usage:
# wait-for-healthy.sh <url> [max_attempts=24] [interval_seconds=5]. Exit 0 healthy, 1 never healthy,
# 2 bad usage, 3 unverifiable: the edge mitigated the probe and no fallback answered.
# `HEALTH_FALLBACK_URLS` is asked only after an edge mitigation, never for an unhealthy answer.

# Mitigation (`cf-mitigated: challenge` on CI egress) gets its own verdict and no retries, since
# every attempt would repeat it: the zone's `challenge_ttl` outlives the whole budget.

set -euo pipefail

# The edge answered, not the Worker; `scripts/ci/health-check.sh` has the sibling test.
# shellcheck source=lib/edge.sh
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/../lib/edge.sh"

URL="${1:-}"
MAX_ATTEMPTS="${2:-24}"
INTERVAL="${3:-5}"

HEALTH_CHECK_PATH="${HEALTH_CHECK_PATH:-.status == \"healthy\"}"
QUIET="${QUIET:-false}"
HEALTH_FALLBACK_URLS="${HEALTH_FALLBACK_URLS:-}"

CURL_MAX_TIME=10

if [ -z "$URL" ]; then
  echo "ERROR: URL is required" >&2
  echo "Usage: wait-for-healthy.sh <url> [max_attempts] [interval_seconds]" >&2
  exit 2
fi

for pair in "max_attempts=$MAX_ATTEMPTS" "interval=$INTERVAL"; do
  case "${pair#*=}" in
    '' | *[!0-9]*)
      echo "ERROR: ${pair%%=*} must be a whole number, got '${pair#*=}'" >&2
      exit 2
      ;;
  esac
done
if [ "$MAX_ATTEMPTS" -lt 1 ]; then
  echo "ERROR: max_attempts must be at least 1" >&2
  exit 2
fi

# The worst case is what is printed and enforced: each attempt may spend `CURL_MAX_TIME`.
BUDGET=$((MAX_ATTEMPTS * CURL_MAX_TIME + (MAX_ATTEMPTS - 1) * INTERVAL))

if [ "$QUIET" != "true" ] && [ -t 1 ]; then
  GREEN='\033[0;32m'; RED='\033[0;31m'; YELLOW='\033[1;33m'; NC='\033[0m'
else
  GREEN=''; RED=''; YELLOW=''; NC=''
fi

log() { if [ "$QUIET" != "true" ]; then echo -e "$@"; fi; }
diag() { echo -e "$@"; }

SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/wait-for-healthy.XXXXXX")
trap 'rm -rf "$SCRATCH"' EXIT
BODY="$SCRATCH/body"
HDRS="$SCRATCH/headers"

# One shot at an alternative origin with the same `HEALTH_CHECK_PATH`, on mitigation only.
FALLBACK_STATUS=""
try_fallback() {
  local url="$1" rc=0 status
  status=$(curl -s -o "$SCRATCH/fbody" -D "$SCRATCH/fhdrs" -w '%{http_code}' \
    --max-time "$CURL_MAX_TIME" "$url" 2>/dev/null) || rc=$?
  [ "$rc" -eq 0 ] || return 1
  ! edge_mitigation_of "$SCRATCH/fhdrs" "$SCRATCH/fbody" "$status" >/dev/null || return 1
  jq empty <"$SCRATCH/fbody" 2>/dev/null || return 1
  jq -e "$HEALTH_CHECK_PATH" <"$SCRATCH/fbody" >/dev/null 2>&1 || return 1
  FALLBACK_STATUS="$status"
}

log "Waiting for ${URL} to become healthy..."
log "  Budget: ${BUDGET}s worst case (${MAX_ATTEMPTS} attempts x ${CURL_MAX_TIME}s request + ${INTERVAL}s interval)"
log ""

START_TIME=$(date +%s)
DEADLINE=$((START_TIME + BUDGET))

last_rc=""
last_status=""
last_url=""
last_note=""
# Non-empty once the edge answered for the Worker; reset on every attempt.
MITIGATION=""

for ((i = 1; i <= MAX_ATTEMPTS; i++)); do
  : >"$BODY"
  : >"$HDRS"

  # `-s`, not `-sf`: the body is the signal, since an unhealthy worker still answers 200.
  rc=0
  written=$(curl -s -o "$BODY" -D "$HDRS" -w '%{http_code} %{url_effective}' \
    --max-time "$CURL_MAX_TIME" "$URL" 2>"$SCRATCH/curlerr") || rc=$?
  last_rc="$rc"
  last_status="${written%% *}"
  last_url="${written#* }"
  [ "$rc" -eq 0 ] || last_status="-"

  if [ "$rc" -eq 0 ]; then
    # Mitigated requests are no evidence: break before parsing, since the challenge repeats.
    if MITIGATION=$(edge_mitigation_of "$HDRS" "$BODY" "$last_status"); then
      last_note="$MITIGATION"
      log "  Attempt ${i}/${MAX_ATTEMPTS} — ${last_note}; not retrying"
      break
    fi

    # Three verdicts, parsed first: `jq -e` alone cannot tell a bad body from a bad filter.
    if ! jq empty <"$BODY" 2>"$SCRATCH/jqerr"; then
      ctype=$(grep -i '^content-type:' "$HDRS" 2>/dev/null | tail -1 | tr -d '\r' | cut -d' ' -f2- || true)
      last_note="HTTP ${last_status}, and the body is not JSON${ctype:+ (${ctype})}"
    else
      jq_rc=0
      jq -e "$HEALTH_CHECK_PATH" <"$BODY" >/dev/null 2>"$SCRATCH/jqerr" || jq_rc=$?
      case "$jq_rc" in
        0)
          ELAPSED=$(($(date +%s) - START_TIME))
          log "${GREEN}✓${NC} Healthy after ${ELAPSED}s (attempt ${i}/${MAX_ATTEMPTS}, HTTP ${last_status})"
          exit 0
          ;;
        1) last_note="HTTP ${last_status}, body did not satisfy: ${HEALTH_CHECK_PATH}" ;;
        *) last_note="HTTP ${last_status}, JSON body, but HEALTH_CHECK_PATH did not compile: $(head -c 200 "$SCRATCH/jqerr" | tr '\n' ' ')" ;;
      esac
    fi
  else
    last_note="curl exit ${rc}: $(head -c 200 "$SCRATCH/curlerr" | tr '\n' ' ')"
  fi

  now=$(date +%s)
  if [ "$i" -lt "$MAX_ATTEMPTS" ] && [ $((now + INTERVAL)) -lt "$DEADLINE" ]; then
    log "  Attempt ${i}/${MAX_ATTEMPTS} — ${last_note}; retrying in ${INTERVAL}s"
    sleep "$INTERVAL"
  elif [ "$i" -lt "$MAX_ATTEMPTS" ]; then
    log "  Attempt ${i}/${MAX_ATTEMPTS} — ${last_note}; budget exhausted"
    break
  fi
done

ELAPSED=$(($(date +%s) - START_TIME))

report_last_attempt() {
  diag ""
  diag "Last attempt:"
  diag "  curl exit code : ${last_rc}"
  diag "  HTTP status    : ${last_status}"
  diag "  effective URL  : ${last_url}      (differs from the request URL only after a redirect)"
  diag "  verdict        : ${last_note}"

  for h in cf-ray cf-mitigated content-type location; do
    value=$(grep -i "^${h}:" "$HDRS" 2>/dev/null | tail -1 | tr -d '\r' || true)
    [ -n "$value" ] && diag "  ${value}"
  done

  diag ""
  if [ -s "$BODY" ]; then
    diag "First 200 bytes of the body:"
    diag "$(head -c 200 "$BODY" | tr -d '\000')"
  else
    diag "The response had no body at all."
  fi
}

if [ -n "$MITIGATION" ]; then
  diag "${RED}✗${NC} ${URL} could not be probed after ${ELAPSED}s — ${MITIGATION}"
  diag ""
  diag "  The request never reached the Worker. This is NOT evidence that the"
  diag "  deployment is unhealthy — it is evidence that this runner is not"
  diag "  allowed to ask. Health at this origin is UNKNOWN."
  report_last_attempt

  if [ -n "$HEALTH_FALLBACK_URLS" ]; then
    diag ""
    diag "Asking the same question at an origin outside the mitigating zone:"
    # shellcheck disable=SC2086
    for fb in $HEALTH_FALLBACK_URLS; do
      if try_fallback "$fb"; then
        diag "  ${GREEN}✓${NC} ${fb} — HTTP ${FALLBACK_STATUS}, satisfies: ${HEALTH_CHECK_PATH}"
        diag ""
        diag "${YELLOW}⚠ DEGRADED${NC} — the deployment is verified, the apex is not."
        diag "  Verified : the assertion above, via ${fb}"
        diag "  NOT verified: that ${URL} itself serves, because the edge will not route to it."
        diag "  Fix the zone, do not leave this in place: see docs/CI_CD.md."
        # Single-line and not a `$GITHUB_OUTPUT` write, which keeps this script free of Actions.
        diag "WAIT_FOR_HEALTHY_DEGRADED=${URL} ${MITIGATION}; verified instead via ${fb}"
        exit 0
      fi
      diag "  ${RED}✗${NC} ${fb} — did not answer healthy either"
    done
    diag ""
    diag "  No fallback origin could verify the deployment, so nothing is known."
  fi
  exit 3
fi

diag "${RED}✗${NC} ${URL} never became healthy — gave up after ${ELAPSED}s of a ${BUDGET}s budget"
report_last_attempt
exit 1
