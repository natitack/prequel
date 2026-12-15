#!/usr/bin/env bash
# `pnpm run cf:login`: sign in to Cloudflare, then give the agents a model through Cloudflare AI
# Gateway unless something already does (ai-gateway.mjs --if-missing). Arguments go to
# `wrangler login`, e.g. `pnpm run cf:login -- --device`.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."
if [ "$#" -eq 0 ]; then
  set -- --callback-host 0.0.0.0
fi
pnpm exec wrangler login "$@"
node scripts/dev/ai-gateway.mjs --if-missing
