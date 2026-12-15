# shellcheck shell=bash
# Telemetry for the local gate: every hook and worktree appends to one JSONL file.
# Functions only; none may fail a hook. Schema: docs/pre-push-gate.md#telemetry-pnpm-run-hooksreport.

hook_stats_file() {
  printf '%s/prequel/hook-stats.jsonl\n' "${XDG_CACHE_HOME:-${HOME:-}/.cache}"
}

hook_stats_row() {
  printf '{"ts":"%s","hook":"%s","hook_version":%d,"run_id":"%s","stage":"%s","duration_s":%d,"outcome":"%s"%s}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" "$2" "$3" "$4" "$5" "$6" "${7:+,$7}"
}

# Past 5000 lines the file keeps its newest 4000. The temp name carries the PID
# because sibling worktrees' hooks can rotate the one shared file at once.
hook_stats_append() {
  local file n
  file=$(hook_stats_file)
  if ! mkdir -p "${file%/*}" 2>/dev/null; then
    cat > /dev/null
    return 0
  fi
  cat >> "$file" 2>/dev/null || return 0
  n=$(wc -l < "$file" 2>/dev/null) || n=0
  if [ "${n:-0}" -gt 5000 ]; then
    { tail -n 4000 "$file" > "$file.tmp.$$" && mv "$file.tmp.$$" "$file"; } 2>/dev/null \
      || rm -f "$file.tmp.$$"
  fi
  return 0
}
