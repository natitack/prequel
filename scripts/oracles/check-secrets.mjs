#!/usr/bin/env node

/**
 * Is the local gateway bound every secret the manifest requires? A local stack is handed only a
 * worker's `[vars]` and `[secrets] required` names, so a name in neither fails closed. Offline.
 */

import { pathToFileURL } from 'node:url';
import { readWorkerConfig } from '../lib/wrangler-scan.mjs';

export const GATEWAY_DIR = 'api-gateway-worker';

/** The names a local stack hands the worker: its `[vars]` and its `[secrets] required`. */
export function localPresentNames(config) {
  return new Set([...(config.varNames.local ?? []), ...(config.secretsRequired.local ?? [])]);
}

export const missingFrom = (required, present) => required.filter((r) => !present.has(r.name));

export function parseArgs(argv) {
  return { json: argv.includes('--json') };
}

/**
 * @typedef {{ name: string, source: string, product?: string, note: string }} Secret
 * @param {string[]} argv
 * @typedef {{ requiredSecretsForEnv: (env: string) => Secret[], readConfig?: Function }} Deps
 * @param {Deps & { log?: Console }} deps
 */
export function run(argv, { requiredSecretsForEnv, readConfig = readWorkerConfig, log = console }) {
  const args = parseArgs(argv);
  const required = requiredSecretsForEnv('local');
  const missing = missingFrom(required, localPresentNames(readConfig(GATEWAY_DIR)));
  if (args.json) {
    const names = (list) => list.map((r) => r.name);
    log.info(JSON.stringify({ required: names(required), missing: names(missing) }, null, 2));
    return missing.length > 0 ? 1 : 0;
  }
  if (missing.length === 0) {
    log.info(
      `✓ secrets:check — the local gateway is bound all ${required.length} secrets the manifest requires.`
    );
    return 0;
  }
  log.error(
    `✗ secrets:check — ${missing.length} required secret(s) the local gateway is never bound:`
  );
  for (const m of missing) {
    log.error(`  - ${m.name}  (${m.source}${m.product ? `:${m.product}` : ''}) — ${m.note}`);
  }
  log.error(
    `Fix: add each to [secrets] required in workers/${GATEWAY_DIR}/wrangler.toml (or to [vars] when ` +
      'it is not a secret), then `pnpm run dev:vars` writes a local value for it.'
  );
  return 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  // Read from the built dist: `@workers/product-manifest` is not linked into the root
  // `node_modules`, so the pnpm wrappers build it first.
  const manifest = await import('../../packages/product-manifest/dist/index.js');
  process.exit(run(process.argv.slice(2), manifest));
}
