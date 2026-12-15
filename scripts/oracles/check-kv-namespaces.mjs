#!/usr/bin/env node

/**
 * Holds `config/kv-namespaces.json`, the list of KV namespaces and what each holds, to the
 * wrangler.toml files. A namespace is bound by name alone: `wrangler deploy` provisions it and
 * binds it, so a committed `id` or `preview_id` names one account's namespace and breaks every
 * other account's deploy. Every binding is declared, and every declaration is bound.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const REGISTRY = 'config/kv-namespaces.json';
export const ENVS = ['local', 'staging', 'production'];

function envOfHeader(inner) {
  if (inner === 'kv_namespaces') return 'local';
  const match = inner.match(/^env\.(staging|production)\.kv_namespaces$/);
  return match ? match[1] : null;
}

/**
 * Every `[[...kv_namespaces]]` entry in a wrangler.toml, as `{ env, binding, ids }`, where `ids`
 * names each id-bearing key the entry sets. Every other section is ignored.
 */
export function parseKvNamespaces(tomlText) {
  const entries = [];
  let current = null;
  for (const raw of tomlText.split(/\r?\n/)) {
    const line = raw.trim();
    const header = line.match(/^\[\[?([^\]]+)\]\]?$/);
    if (header) {
      if (current) entries.push(current);
      const env = envOfHeader(header[1].trim());
      current = env ? { env, binding: null, ids: [] } : null;
      continue;
    }
    if (!current) continue;
    const kv = line.match(/^(\w+)\s*=\s*"([^"]*)"/);
    if (!kv) continue;
    if (kv[1] === 'binding') current.binding = kv[2];
    else if (kv[1] === 'id' || kv[1] === 'preview_id') current.ids.push(kv[1]);
  }
  if (current) entries.push(current);
  return entries;
}

/** worker -> its KV entries, for every worker under `workers/` with a wrangler.toml. */
function readWorkerEntries(root) {
  const dir = join(root, 'workers');
  if (!existsSync(dir)) return {};
  const out = {};
  for (const worker of readdirSync(dir).sort()) {
    const toml = join(dir, worker, 'wrangler.toml');
    if (existsSync(toml)) out[worker] = parseKvNamespaces(readFileSync(toml, 'utf8'));
  }
  return out;
}

/** The findings for one registry against the workers' KV entries; empty means in sync. */
export function kvFindings(registry, entriesByWorker) {
  const errors = [];
  const byBinding = new Map();
  for (const ns of registry.namespaces ?? []) {
    if (byBinding.has(ns.binding)) errors.push(`${REGISTRY} declares "${ns.binding}" twice`);
    byBinding.set(ns.binding, ns);
    if (!ns.concern)
      errors.push(`${REGISTRY}: "${ns.binding}" has no \`concern\` saying what it holds`);
    for (const env of ns.envs ?? []) {
      if (!ENVS.includes(env))
        errors.push(`${REGISTRY}: "${ns.binding}" names unknown env "${env}"`);
    }
  }

  for (const [worker, entries] of Object.entries(entriesByWorker)) {
    for (const entry of entries) {
      const where = `workers/${worker}/wrangler.toml [${entry.env}] "${entry.binding ?? '(no binding)'}"`;
      if (!entry.binding) {
        errors.push(`${where} is a kv_namespaces block with no binding`);
        continue;
      }
      if (entry.ids.length > 0) {
        errors.push(
          `${where} sets ${entry.ids.join(' and ')} — remove it: wrangler provisions and binds the namespace by name, and an id names one account's namespace`
        );
      }
      const ns = byBinding.get(entry.binding);
      if (!ns) {
        errors.push(`${where} is not declared in ${REGISTRY} — add it, with the concern it holds`);
      } else if (!ns.boundBy.includes(worker)) {
        errors.push(`${where} is bound here, but ${REGISTRY}'s boundBy for it omits "${worker}"`);
      } else if (!(ns.envs ?? []).includes(entry.env)) {
        errors.push(
          `${where} is bound here, but ${REGISTRY} does not declare it for [${entry.env}]`
        );
      }
    }
  }

  for (const ns of byBinding.values()) {
    for (const worker of ns.boundBy ?? []) {
      for (const env of ns.envs ?? []) {
        const bound = (entriesByWorker[worker] ?? []).some(
          (e) => e.env === env && e.binding === ns.binding
        );
        if (!bound) {
          errors.push(
            `workers/${worker}/wrangler.toml [${env}] does not bind "${ns.binding}", which ${REGISTRY} declares there`
          );
        }
      }
    }
  }
  return errors;
}

function main() {
  const registry = JSON.parse(readFileSync(join(ROOT, REGISTRY), 'utf8'));
  const errors = kvFindings(registry, readWorkerEntries(ROOT));
  if (errors.length > 0) {
    console.error('KV namespace drift detected:\n');
    for (const e of errors) console.error(`  ✗ ${e}`);
    console.error(
      `\n${errors.length} problem(s). Reconcile ${REGISTRY} with the wrangler.toml files.`
    );
    process.exit(1);
  }
  console.log(
    `${REGISTRY} is in sync with the wrangler configs (${registry.namespaces.length} namespaces checked).`
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
