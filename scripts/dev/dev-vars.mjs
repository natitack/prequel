#!/usr/bin/env node
/**
 * Writes each worker's gitignored `.dev.vars` from its `[secrets] required` names. A secret's
 * random value is shared by every worker naming it; an existing value is never rewritten.
 */

import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { ROOT, workerConfigFromText } from '../lib/wrangler-scan.mjs';

const FILE = '.dev.vars';
const HEADER =
  '# Local values for `wrangler dev`, written by scripts/dev/dev-vars.mjs. Gitignored.\n' +
  '# An existing value is never rewritten, so edit one here to keep it.\n';

/** A name read as a credential: it gets a random value. */
const SECRET = /(?:SECRET|TOKEN|_KEY)$/;
const OWNER_EMAILS = /_OWNER_EMAILS$/;
const OWNER_PLACEHOLDER = 'owner@example.com';

const randomSecret = () => randomBytes(32).toString('base64url');

/** `NAME=value` pairs of a dotenv file, in order; quotes and a leading `export` are dropped. */
export function parseDevVars(text) {
  const vars = new Map();
  for (const raw of String(text ?? '').split('\n')) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(raw);
    if (!m || raw.trimStart().startsWith('#')) continue;
    vars.set(m[1], m[2].replace(/^(['"])(.*)\1$/, '$2'));
  }
  return vars;
}

/** Random for a credential, the owner for an owner list, else empty. */
export function localValue(name, { env, random = randomSecret }) {
  if (SECRET.test(name)) return random();
  if (OWNER_EMAILS.test(name)) return env.PREQUEL_OWNER_EMAIL || OWNER_PLACEHOLDER;
  return '';
}

/** `text` with each wanted name it lacks appended; a name already present keeps its value. */
export function mergeDevVars(text, wanted) {
  const have = parseDevVars(text);
  const missing = wanted.filter(([name]) => !have.has(name));
  if (missing.length === 0) return { text, added: [] };
  let out = text ?? HEADER;
  if (out !== '' && !out.endsWith('\n')) out += '\n';
  for (const [name, value] of missing) out += `${name}=${value}\n`;
  return { text: out, added: missing.map(([name]) => name) };
}

/**
 * Each worker's new `.dev.vars`. A value one file holds is reused for the others; `conflicts`
 * names a credential two files disagree on, which this never resolves by rewriting either.
 *
 * @param {Record<string, { dir: string, secretsRequired: { local: string[] | null } }>} configs
 * @param {{
 *   env: Record<string, string | undefined>,
 *   existing: Record<string, string | null | undefined>,
 *   random?: () => string,
 * }} opts
 */
export function planDevVars(configs, { env, existing, random = randomSecret }) {
  const shared = new Map();
  const conflicts = new Set();
  for (const text of Object.values(existing)) {
    for (const [name, value] of parseDevVars(text)) {
      if (!SECRET.test(name)) continue;
      if (shared.has(name) && shared.get(name) !== value) conflicts.add(name);
      if (!shared.has(name)) shared.set(name, value);
    }
  }

  /** @type {Record<string, { text: string, added: string[] }> & { conflicts?: string[] }} */
  const plan = {};
  for (const cfg of Object.values(configs)) {
    const required = cfg.secretsRequired.local ?? [];
    if (required.length === 0) continue;
    const wanted = required.map((name) => {
      if (!shared.has(name)) shared.set(name, localValue(name, { env, random }));
      return [name, SECRET.test(name) ? shared.get(name) : localValue(name, { env, random })];
    });
    plan[cfg.dir] = mergeDevVars(existing[cfg.dir] ?? null, wanted);
  }
  if (conflicts.size > 0) plan.conflicts = [...conflicts].sort();
  return plan;
}

function main() {
  // The tests point this at a synthetic repository.
  const root = process.env.DEV_VARS_ROOT ?? ROOT;
  const workers = join(root, 'workers');
  const configs = {};
  const existing = {};
  for (const dir of readdirSync(workers).sort()) {
    const toml = join(workers, dir, 'wrangler.toml');
    if (!existsSync(toml)) continue;
    configs[dir] = workerConfigFromText(dir, readFileSync(toml, 'utf8'));
    const file = join(workers, dir, FILE);
    existing[dir] = existsSync(file) ? readFileSync(file, 'utf8') : null;
  }

  const { conflicts = [], ...plan } = planDevVars(configs, { env: process.env, existing });
  let changed = 0;
  for (const [dir, { text, added }] of Object.entries(plan)) {
    if (added.length === 0) continue;
    writeFileSync(join(workers, dir, FILE), text, { mode: 0o600 });
    console.log(`[dev-vars] workers/${dir}/${FILE}: +${added.join(', ')}`);
    changed += 1;
  }
  if (changed === 0) console.log(`[dev-vars] every worker's ${FILE} is up to date`);
  for (const name of conflicts) {
    console.warn(
      `[dev-vars] ${name} differs between workers' ${FILE} files, so calls between them fail. Delete the line from each file and run \`pnpm run dev:vars\` again.`
    );
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
