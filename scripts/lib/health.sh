#!/usr/bin/env bash
#
# Single-shot probes for a local dev stack. Each echoes what it saw and returns 0 or 1.
# The body is the signal: `unhealthy` answers 200, and SPA hosts serve index.html for any path.

port_listening() {
  ss -tlnp 2>/dev/null | grep -q ":${1} "
}

# The optional second argument is a JSON array of service names to ignore: the gateway's
# aggregate `/health` reports a backend that is not running, which stack:check skips.
probe_worker_health() {
  local port=$1
  local skip=${2:-}
  local raw code body
  raw="$(curl -s -w '\n%{http_code}' --max-time 5 "http://127.0.0.1:${port}/health?includeExternal=true" 2>/dev/null || true)"
  code="${raw##*$'\n'}"
  body="${raw%$'\n'*}"
  printf '%s' "$body"
  [ -n "$body" ] && [ "$body" != "$raw" ] || return 1

  if [ -n "$skip" ] && [ "$skip" != "[]" ] && printf '%s' "$body" | jq -e 'has("services")' >/dev/null 2>&1; then
    printf '%s' "$body" | jq -e --argjson skip "$skip" '
      .services
      | to_entries
      | map(select((.key as $k | $skip | index($k)) | not))
      | (length > 0) and all(.value.status == "healthy")
    ' >/dev/null 2>&1 || return 1
    return 0
  fi

  case "$code" in 2??) ;; *) return 1 ;; esac
  printf '%s' "$body" | jq -e '.status == "healthy"' >/dev/null 2>&1 || return 1
}

probe_spa() {
  local port=$1
  local ctype api
  ctype="$(curl -sf --max-time 5 -o /dev/null -w '%{content_type}' "http://127.0.0.1:${port}/" 2>/dev/null || true)"
  printf '%s' "$ctype"
  case "$ctype" in
    text/html*) ;;
    *) return 1 ;;
  esac
  api="$(curl -s --max-time 5 "http://127.0.0.1:${port}/api/health" 2>/dev/null || true)"
  [ -n "$api" ] || return 1
  printf '%s' "$api" | jq -e 'has("status")' >/dev/null 2>&1 || return 1
}
