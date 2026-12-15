#!/usr/bin/env bash
#
# Manages the Chromium container that screenshot capture connects to over CDP. Chromium launched
# directly in this devcontainer hangs in page.screenshot(); inside a `docker run` container it
# does not. `--network host` is load-bearing: Chromium binds DevTools only to loopback.
#
# Usage: start (idempotent), stop or status

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DOCKERFILE_DIR="$REPO_ROOT/packages/spa-e2e/docker"
IMAGE_TAG="prequel/screenshot-chrome:local"
CONTAINER_NAME="prequel-screenshot-chrome"
PORT=9222

is_running() {
  [ "$(docker inspect -f '{{.State.Running}}' "$CONTAINER_NAME" 2>/dev/null || echo false)" = "true" ]
}

cmd_start() {
  if is_running; then
    echo "already running — CDP endpoint: http://localhost:$PORT"
    exit 0
  fi
  docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true

  echo "▶ building $IMAGE_TAG..."
  docker build -q -t "$IMAGE_TAG" "$DOCKERFILE_DIR" >/dev/null

  echo "▶ starting $CONTAINER_NAME..."
  docker run -d --name "$CONTAINER_NAME" --network host "$IMAGE_TAG" >/dev/null

  for _ in $(seq 1 15); do
    curl -sf "http://localhost:$PORT/json/version" >/dev/null 2>&1 && break
    sleep 1
  done
  curl -sf "http://localhost:$PORT/json/version" >/dev/null 2>&1 ||
    { echo "✗ did not become reachable on :$PORT — check: docker logs $CONTAINER_NAME" >&2; exit 1; }

  echo "✓ up — CDP endpoint: http://localhost:$PORT"
  echo "  PLAYWRIGHT_CDP_ENDPOINT=http://localhost:$PORT pnpm --filter @lab/ui run shots"
}

cmd_stop() {
  docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
  echo "stopped"
}

cmd_status() {
  if is_running; then
    echo "running — CDP endpoint: http://localhost:$PORT"
  else
    echo "not running"
  fi
}

case "${1:-}" in
  start) cmd_start ;;
  stop) cmd_stop ;;
  status) cmd_status ;;
  *)
    echo "usage: $0 {start|stop|status}" >&2
    exit 2
    ;;
esac
