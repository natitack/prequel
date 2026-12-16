#!/usr/bin/env bash
# `pnpm run cf:login`: sign in to Cloudflare, then give the agents a model through Cloudflare AI
# Gateway unless something already does (ai-gateway.mjs --if-missing). Arguments go to
# `wrangler login`, e.g. `pnpm run cf:login -- --device`.
set -euo pipefail

# The port .devcontainer/docker-compose.yml publishes for the callback; the two must match.
CALLBACK_PORT=8976

cd "$(dirname "${BASH_SOURCE[0]}")/../.."
if [ "$#" -eq 0 ]; then
  set -- --callback-host 0.0.0.0 --callback-port "$CALLBACK_PORT"
fi
pnpm exec wrangler login "$@"
node scripts/dev/ai-gateway.mjs --if-missing
