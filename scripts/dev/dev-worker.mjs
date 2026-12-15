#!/usr/bin/env node
/**
 * `wrangler dev` with this worktree's slot applied: shifts ports and sets DEV_SLOT.
 * Points WRANGLER_REGISTRY_PATH here: wrangler's default registry is global, keyed by name.
 * No offset is ever written to a file.
 */

import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { readWorkerConfig } from '../lib/wrangler-scan.mjs';
import { offsetFromEnv, shiftPort, registryPathFor, slotForOffset } from '../lib/dev-ports.mjs';
import { FRONT_DOOR_PORT } from '../lib/ports.mjs';
import { PUBLIC_BASE_VAR, parsePublicBase } from '../lib/public-base.mjs';

/** `[key, value]` for each top-level `[vars]` entry holding a `host:port`. */
function topLevelVarsWithPorts(tomlPath) {
  let text;
  try {
    text = readFileSync(tomlPath, 'utf8');
  } catch {
    return [];
  }
  const out = [];
  let inVars = false;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('#')) continue;
    const section = /^\[+([^\]]+)\]+$/.exec(line);
    if (section) {
      inVars = section[1].trim() === 'vars';
      continue;
    }
    if (!inVars) continue;
    const kv = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*"([^"]*)"/.exec(line);
    if (kv && /:\d{4,5}\b/.test(kv[2])) out.push([kv[1], kv[2]]);
  }
  return out;
}

const cwd = process.cwd();
const dir = basename(cwd);
const repoRoot = resolve(cwd, '..', '..');

let offset;
try {
  offset = offsetFromEnv();
} catch (e) {
  console.error(`dev-worker: ${e.message}`);
  process.exit(2);
}

let cfg;
try {
  cfg = readWorkerConfig(dir);
} catch (e) {
  console.error(`dev-worker: cannot read workers/${dir}/wrangler.toml — ${e.message}`);
  process.exit(2);
}

const expectedRegistry = registryPathFor(repoRoot);

// Refuse an inherited registry: another worktree's would cross-wire local D1 silently.
const inherited = process.env.WRANGLER_REGISTRY_PATH;
if (inherited && resolve(inherited) !== resolve(expectedRegistry)) {
  console.error('');
  console.error('✗ WRANGLER_REGISTRY_PATH points at a different worktree.');
  console.error(`    inherited: ${inherited}`);
  console.error(`    expected : ${expectedRegistry}`);
  console.error('');
  console.error("  Service bindings would resolve to another worktree's workers and read/write");
  console.error('  its local D1, with nothing in either log to say so. Open a fresh shell in');
  console.error('  this worktree, or unset WRANGLER_REGISTRY_PATH.');
  console.error('');
  process.exit(1);
}

const bundleDir = process.env.DEV_BUNDLE_DIR ? resolve(process.env.DEV_BUNDLE_DIR, dir) : null;
const bundle =
  bundleDir !== null && existsSync(bundleDir)
    ? readdirSync(bundleDir).find((file) => file.endsWith('.js'))
    : undefined;
const serve = bundle
  ? [resolve(bundleDir, bundle), '--no-bundle', '--config', resolve(cwd, 'wrangler.toml')]
  : [];
if (bundle) console.log(`[dev-worker] ${dir}: serving the bundle at ${bundleDir} (--no-bundle)`);

const args = ['dev', ...serve, '--persist-to', '.wrangler/state'];

const port = shiftPort(cfg.dev?.port, offset);
const inspectorPort = shiftPort(cfg.dev?.inspectorPort, offset);
if (port) args.push('--port', String(port));
if (inspectorPort) args.push('--inspector-port', String(inspectorPort));

// [vars] naming this stack move with its slot: a front-door host or a bare dev port.
// The front door's own port never moves, so the shared OAuth callback stays put.
const slot = slotForOffset(offset);
if (slot > 0) {
  // cfg.path is the worker directory, relative to the repo root, not the toml.
  for (const [key, value] of topLevelVarsWithPorts(resolve(cwd, 'wrangler.toml'))) {
    const moved = value
      .replace(
        new RegExp(`\\b([a-z0-9-]+)\\.localhost:${FRONT_DOOR_PORT}\\b`, 'gi'),
        (_m, label) => `${label}.s${slot}.localhost:${FRONT_DOOR_PORT}`
      )
      .replace(
        /\b(localhost|127\.0\.0\.1|0\.0\.0\.0|[a-z0-9-]+\.lvh\.me):(\d{4,5})\b/gi,
        (m, host, p) =>
          Number(p) === FRONT_DOOR_PORT ? m : `${host}:${shiftPort(Number(p), offset)}`
      );
    if (moved !== value) args.push('--var', `${key}:${moved}`);
  }
}
// Manifest-derived hosts sit in no [vars] value; localDomainSet applies the slot to them.
args.push('--var', `DEV_SLOT:${slot}`);

// A stack served on a public base (through a tunnel) is always slot 0.
let publicBase;
try {
  publicBase = parsePublicBase(process.env[PUBLIC_BASE_VAR]);
} catch (e) {
  console.error(`dev-worker: ${e.message}`);
  process.exit(2);
}
if (publicBase !== null && slot > 0) {
  console.error(`dev-worker: ${PUBLIC_BASE_VAR} names a slot-0 stack, and this is slot ${slot}`);
  process.exit(2);
}
if (publicBase !== null) {
  args.push('--var', `${PUBLIC_BASE_VAR}:${publicBase}`);
  // The browser is on https and the tunnel delivers http; wrangler rewrites header URLs to
  // the scheme it believes the worker is served on, so auth would refuse the stack's own SPA.
  args.push('--upstream-protocol', 'https');
}

if ((cfg.secretsRequired?.local ?? []).length > 0 && !existsSync(resolve(cwd, '.dev.vars'))) {
  console.warn(
    `[dev-worker] ${dir}: no .dev.vars, so its [secrets] are unset; run \`pnpm run dev:vars\``
  );
}

args.push(...process.argv.slice(2));

if (offset > 0) {
  console.log(
    `[dev-worker] ${dir}: slot ${slotForOffset(offset)} (+${offset}) → port ${port}, inspector ${inspectorPort}`
  );
}

// The base reaches the worker as the --var alone: a same-named process value would shadow it.
const childEnv = { ...process.env, WRANGLER_REGISTRY_PATH: expectedRegistry };
delete childEnv[PUBLIC_BASE_VAR];
const child = spawn('wrangler', args, { stdio: 'inherit', env: childEnv });

for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => child.kill(sig));
}
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
