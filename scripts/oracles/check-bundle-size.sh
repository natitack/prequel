#!/bin/bash
# Each worker's bundle must stay under Cloudflare's 10MB limit after gzip; warns at 5MB.
# Usage: `BUNDLE_SIZE_WORKERS="notes-worker api-gateway-worker"` checks only those workers.
#
# Dry-runs run `BUNDLE_SIZE_JOBS` at a time, so memory is bounded by the script itself.

set -euo pipefail

JOBS="${BUNDLE_SIZE_JOBS:-4}"
if ! [[ $JOBS =~ ^[1-9][0-9]*$ ]]; then
  echo "BUNDLE_SIZE_JOBS must be a positive integer, got '$JOBS'" >&2
  exit 2
fi

WARN_BYTES=$((5 * 1024 * 1024))
LIMIT_BYTES=$((10 * 1024 * 1024))
# `BUNDLE_SIZE_KEEP=<dir>` keeps each bundle for inspection.
KEEP="${BUNDLE_SIZE_KEEP:-}"
if [ -n "$KEEP" ]; then
  mkdir -p "$KEEP"
  OUTDIR="$KEEP"
else
  OUTDIR=$(mktemp -d /tmp/bundle-size-check.XXXXXX)
fi
LOGDIR=$(mktemp -d /tmp/bundle-size-logs.XXXXXX)

cleanup() {
  rm -rf "$LOGDIR"
  [ -n "$KEEP" ] || rm -rf "$OUTDIR"
}
trap cleanup EXIT

declare -a WORKER_DIRS=()
if [ -n "${BUNDLE_SIZE_WORKERS:-}" ]; then
  for name in $BUNDLE_SIZE_WORKERS; do
    if [ -f "workers/$name/wrangler.toml" ]; then
      WORKER_DIRS+=("workers/$name")
    else
      echo "   ⚠️  $name: no workers/$name/wrangler.toml — skipping"
    fi
  done
  if [ "${#WORKER_DIRS[@]}" -eq 0 ]; then
    echo "   No matching workers to check — skipping bundle size."
    exit 0
  fi
else
  for wrangler_toml in workers/*/wrangler.toml; do
    WORKER_DIRS+=("$(dirname "$wrangler_toml")")
  done
fi

# SPA workers' assets are not checked: their directories come from `vite build`, skipped here.
assets_dir_missing() {
  local worker_dir="$1"
  local toml="$worker_dir/wrangler.toml"
  grep -q '^\[assets\]' "$toml" || return 1
  local dir
  dir=$(sed -n '/^\[assets\]/,/^\[/p' "$toml" | grep -m1 '^[[:space:]]*directory' |
    sed 's/.*=[[:space:]]*//; s/^"//; s/"$//')
  [ -n "$dir" ] && [ ! -d "$worker_dir/$dir" ]
}

# An assets-only worker has no `main`, so there is no bundle to measure.
has_main() {
  sed -n '/^\[/q; p' "$1/wrangler.toml" | grep -q '^[[:space:]]*main[[:space:]]*='
}

check_worker() {
  local worker_dir="$1"
  local worker_name="$2"
  local log="$LOGDIR/$worker_name"

  if ! has_main "$worker_dir"; then
    echo "   ⏭️  $worker_name: assets-only (no \`main\`) — no script to measure; static assets are not subject to the script limit" > "$log"
    return 0
  fi

  if assets_dir_missing "$worker_dir"; then
    echo "   ⏭️  $worker_name: static assets not built — size check skipped (script is a thin proxy; assets are not subject to the script limit)" > "$log"
    return 0
  fi

  # A bundle that will not build is a hard failure: a size check that cannot build verified nothing.
  if ! npx wrangler deploy --dry-run \
      --outdir "$OUTDIR/$worker_name" \
      --config "$worker_dir/wrangler.toml" > "$LOGDIR/$worker_name.build" 2>&1; then
    {
      echo "   ❌ $worker_name: wrangler dry-run failed — cannot verify bundle size"
      sed 's/^/        /' "$LOGDIR/$worker_name.build" | tail -25
    } > "$log"
    return 1
  fi

  local bundle_file
  bundle_file=$(find "$OUTDIR/$worker_name" -name "*.js" -type f | head -1)
  if [ -z "$bundle_file" ]; then
    echo "   ❌ $worker_name: dry-run succeeded but produced no JS bundle — cannot verify bundle size" > "$log"
    return 1
  fi

  local raw_size gzip_size raw_kb gzip_kb
  raw_size=$(wc -c < "$bundle_file")
  gzip_size=$(gzip -c "$bundle_file" | wc -c)
  raw_kb=$((raw_size / 1024))
  gzip_kb=$((gzip_size / 1024))

  if [ "$gzip_size" -gt "$LIMIT_BYTES" ]; then
    echo "   ❌ $worker_name: ${gzip_kb}KB gzipped (limit: $((LIMIT_BYTES / 1024 / 1024))MB) — EXCEEDS LIMIT" > "$log"
    return 1
  elif [ "$gzip_size" -gt "$WARN_BYTES" ]; then
    echo "   ⚠️  $worker_name: ${gzip_kb}KB gzipped (warning: >$((WARN_BYTES / 1024 / 1024))MB)" > "$log"
    return 0
  else
    echo "   ✅ $worker_name: ${raw_kb}KB raw, ${gzip_kb}KB gzipped" > "$log"
    return 0
  fi
}

# A worker passes by writing its `.ok` marker; `wait -n` reaps jobs before their status is read.
declare -a NAMES=()
for worker_dir in "${WORKER_DIRS[@]}"; do
  worker_name=$(basename "$worker_dir")
  NAMES+=("$worker_name")
  while [ "$(jobs -rp | wc -l)" -ge "$JOBS" ]; do
    wait -n || true
  done
  { check_worker "$worker_dir" "$worker_name" && : > "$LOGDIR/$worker_name.ok"; } &
done
wait

FAILED=false
for worker_name in "${NAMES[@]}"; do
  [ -e "$LOGDIR/$worker_name.ok" ] || FAILED=true
done

for worker_name in "${NAMES[@]}"; do
  if [ -s "$LOGDIR/$worker_name" ]; then
    cat "$LOGDIR/$worker_name"
  fi
done

if [ "$FAILED" = true ]; then
  echo ""
  echo "Bundle size check failed. Either a worker exceeds the Cloudflare Workers"
  echo "size limit, or its bundle could not be built (see the ❌ lines above)."
  echo ""
  echo "If the failure is 'Could not resolve \"@workers/<pkg>\"', the workspace"
  echo "package needs building first — wrangler's esbuild resolves it to ./dist:"
  echo "    pnpm --filter @workers/shared run build"
  echo "    pnpm --filter @workers/product-manifest run build"
  echo "    pnpm --filter @workers/spa-host run build"
  echo ""
  echo "Otherwise: remove unnecessary dependencies or split into multiple workers."
  exit 1
fi
