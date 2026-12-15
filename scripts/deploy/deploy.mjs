#!/usr/bin/env node
/**
 * `pnpm run deploy`: every worker to the account `wrangler login` chose, in `topoOrder()`, with no
 * ids committed. Each step is idempotent, so a re-run finishes a failed one: write the account's
 * workers.dev subdomain into the manifest; build; per worker, migrate a D1 that exists, deploy
 * (wrangler provisions a missing D1 or KV by name) and migrate one it made; set each missing
 * `[secrets] required` name, a shared one everywhere; and with `--bootstrap`, or once the owner
 * allowlist is first set, print a sign-in link: docs/deployment-guide.md#first-sign-in.
 * Flags: `--env production|staging` (default production), `--owner <email>`, `--bootstrap`.
 * In CI (`CI` set) it never prompts and never bootstraps.
 */
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { ROOT, readAllWorkerConfigs, topoOrder } from '../lib/wrangler-scan.mjs';

export const DEPLOY_ENVS = ['production', 'staging'];
export const ACCOUNT_FILE = 'packages/product-manifest/src/account.ts';
export const PLACEHOLDER_SUBDOMAIN = 'your-subdomain';
/** The gateway secret the owner-bootstrap route reads: `<sha256 hex>.<expiry epoch ms>`. */
export const BOOTSTRAP_SECRET = 'OWNER_BOOTSTRAP';
export const BOOTSTRAP_TTL_MS = 15 * 60 * 1000;
/** Regenerated after the subdomain changes: each derives a file from the manifest's apexes. */
export const DERIVED_GENERATORS = ['gen:topology', 'gen:public-apps', 'gen:spa-headers'];

/** Names whose value is random, never typed. Anything else must have a rule below. */
const GENERATED = new Set([
  'GATEWAY_SECRET',
  'BETTER_AUTH_SECRET',
  'DEBUG_AUTH_TOKEN',
  'E2E_TEST_SECRET',
]);

/** @param {string[]} argv */
export function parseDeployArgs(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      env: { type: 'string', default: 'production' },
      owner: { type: 'string' },
      bootstrap: { type: 'boolean', default: false },
    },
    strict: true,
  });
  if (!DEPLOY_ENVS.includes(values.env)) {
    throw new Error(`--env must be one of ${DEPLOY_ENVS.join(', ')}, not '${values.env}'`);
  }
  if (values.owner !== undefined && !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(values.owner)) {
    throw new Error(`--owner '${values.owner}' is not an email address`);
  }
  return { env: values.env, owner: values.owner, bootstrap: values.bootstrap };
}

/** `account.ts` with its subdomain replaced, or null when the text has no such constant. */
export function withSubdomain(text, subdomain) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(subdomain)) {
    throw new Error(`'${subdomain}' is not a workers.dev subdomain`);
  }
  const pattern = /(export const WORKERS_DEV_SUBDOMAIN = ')[^']*(';)/;
  if (!pattern.test(text)) return null;
  return text.replace(pattern, `$1${subdomain}$2`);
}

/**
 * The secrets to set, per worker dir. A name with a shared value (generated, or derived) is set
 * on every worker requiring it when any one of them lacks it.
 *
 * @param {{ dir: string, required: string[], present: string[] }[]} workers
 * @param {{
 *   ownerEnvVars: string[], owner?: string, allowedOrigins: string, random?: () => string
 * }} opts
 * @returns {{ plan: Record<string, Record<string, string>>, needsOwner: boolean }}
 */
export function planSecrets(workers, opts) {
  const random = opts.random ?? (() => randomBytes(32).toString('hex'));
  const owners = new Set(opts.ownerEnvVars);
  const missing = new Set();
  for (const w of workers) {
    for (const name of w.required) if (!w.present.includes(name)) missing.add(name);
  }

  const values = {};
  let needsOwner = false;
  for (const name of missing) {
    if (GENERATED.has(name)) values[name] = random();
    else if (name === 'ALLOWED_ORIGINS') values[name] = opts.allowedOrigins;
    else if (owners.has(name)) {
      if (opts.owner) values[name] = opts.owner;
      else needsOwner = true;
    } else {
      throw new Error(
        `no rule for secret ${name}: give it one in scripts/deploy/deploy.mjs (GENERATED, or derived)`
      );
    }
  }

  /** @type {Record<string, Record<string, string>>} */
  const plan = {};
  for (const w of workers) {
    for (const name of w.required) {
      if (values[name] === undefined) continue;
      plan[w.dir] ??= {};
      plan[w.dir][name] = values[name];
    }
  }
  return { plan, needsOwner };
}

/** A fresh single-use token, and the secret value that lets the gateway accept it once. */
export function bootstrapToken(now = Date.now(), bytes = randomBytes(32)) {
  const token = Buffer.from(bytes).toString('base64url');
  const hash = createHash('sha256').update(token).digest('hex');
  return { token, secret: `${hash}.${now + BOOTSTRAP_TTL_MS}` };
}

// ── I/O ─────────────────────────────────────────────────────────────────────

const CF_API = 'https://api.cloudflare.com/client/v4';

function wrangler(dir, args, { input, capture = false } = {}) {
  return execFileSync('pnpm', ['exec', 'wrangler', ...args], {
    cwd: join(ROOT, dir),
    input,
    encoding: 'utf8',
    stdio: [input === undefined ? 'inherit' : 'pipe', capture ? 'pipe' : 'inherit', 'inherit'],
  });
}

async function cfGet(token, path) {
  const res = await fetch(`${CF_API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const body = await res.json();
  return { ok: res.ok && body.success, result: body.result, errors: body.errors ?? [] };
}

/** wrangler's own login (OAuth or CLOUDFLARE_API_TOKEN), and the one account it reaches. */
export async function cloudflareLogin() {
  let auth;
  try {
    auth = JSON.parse(
      wrangler('workers/api-gateway-worker', ['auth', 'token', '--json'], { capture: true })
    );
  } catch {
    throw new Error('not logged in to Cloudflare: run `pnpm exec wrangler login`, then try again');
  }
  if (auth.type !== 'oauth' && auth.type !== 'api_token') {
    throw new Error('this needs an OAuth login or CLOUDFLARE_API_TOKEN, not a global API key');
  }
  let accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!accountId) {
    const accounts = await cfGet(auth.token, '/accounts');
    if (!accounts.ok || accounts.result.length === 0)
      throw new Error('no Cloudflare account is visible to this login');
    if (accounts.result.length > 1) {
      const list = accounts.result.map((a) => `  ${a.id}  ${a.name}`).join('\n');
      throw new Error(
        `this login sees several accounts; set CLOUDFLARE_ACCOUNT_ID to one:\n${list}`
      );
    }
    accountId = accounts.result[0].id;
  }
  return { token: auth.token, accountId };
}

export async function resolveAccount() {
  const { token, accountId } = await cloudflareLogin();
  const sub = await cfGet(token, `/accounts/${accountId}/workers/subdomain`);
  if (!sub.ok || !sub.result?.subdomain) {
    throw new Error(
      'this account has no workers.dev subdomain yet: open the Cloudflare dashboard, ' +
        'Workers & Pages, choose one, then deploy again'
    );
  }
  return { accountId, subdomain: sub.result.subdomain };
}

function writeSubdomain(subdomain) {
  const path = join(ROOT, ACCOUNT_FILE);
  const text = readFileSync(path, 'utf8');
  const next = withSubdomain(text, subdomain);
  if (next === null) throw new Error(`${ACCOUNT_FILE} no longer declares WORKERS_DEV_SUBDOMAIN`);
  if (next === text) return false;
  writeFileSync(path, next);
  for (const gen of DERIVED_GENERATORS)
    execFileSync('pnpm', ['run', gen], { cwd: ROOT, stdio: 'inherit' });
  return true;
}

function secretNames(dir, env) {
  try {
    const list = JSON.parse(
      wrangler(dir, ['secret', 'list', '--env', env, '--format', 'json'], { capture: true })
    );
    return list.map((s) => s.name);
  } catch {
    return [];
  }
}

async function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

async function main() {
  const args = parseDeployArgs(process.argv.slice(2));
  const inCi = Boolean(process.env.CI);
  const { env } = args;

  const { accountId, subdomain } = await resolveAccount();
  process.env.CLOUDFLARE_ACCOUNT_ID = accountId;
  if (writeSubdomain(subdomain)) {
    console.log(
      `\nWrote workers.dev subdomain '${subdomain}' to ${ACCOUNT_FILE}; commit it with the regenerated files.`
    );
  }

  execFileSync('pnpm', ['exec', 'turbo', 'run', 'build'], { cwd: ROOT, stdio: 'inherit' });
  const { PRODUCTS } = await import('../../packages/product-manifest/dist/index.js');

  const configs = readAllWorkerConfigs();
  const order = topoOrder(configs);
  const existingDbs = new Set(
    JSON.parse(
      wrangler('workers/api-gateway-worker', ['d1', 'list', '--json'], { capture: true })
    ).map((d) => d.name)
  );

  for (const dir of order) {
    const cfg = configs[dir];
    const path = cfg.path;
    const dbs = cfg.d1[env].map((d) => d.databaseName).filter(Boolean);
    for (const db of dbs.filter((d) => existingDbs.has(d))) {
      wrangler(path, ['d1', 'migrations', 'apply', db, '--remote', '--env', env]);
    }
    console.log(`\n▸ deploying ${dir} (${env})`);
    wrangler(path, ['deploy', '--env', env]);
    for (const db of dbs.filter((d) => !existingDbs.has(d))) {
      wrangler(path, ['d1', 'migrations', 'apply', db, '--remote', '--env', env]);
    }
  }

  const ownerEnvVars = PRODUCTS.flatMap((p) => p.auth?.signIn?.ownerEmailEnvVar ?? []);
  const allowedOrigins = PRODUCTS.map((p) => p.domains[env].apex).join(',');
  const workers = order
    .filter((dir) => (configs[dir].secretsRequired.local ?? []).length > 0)
    .map((dir) => ({
      dir,
      required: configs[dir].secretsRequired.local,
      present: secretNames(configs[dir].path, env),
    }));

  let owner = args.owner;
  let { plan, needsOwner } = planSecrets(workers, { ownerEnvVars, owner, allowedOrigins });
  if (needsOwner) {
    if (inCi)
      throw new Error(
        `set the owner allowlist once from a terminal: pnpm run deploy -- --owner <email>`
      );
    owner = parseDeployArgs([
      '--owner',
      await ask('Owner email (the one account allowed to sign in): '),
    ]).owner;
    ({ plan } = planSecrets(workers, { ownerEnvVars, owner, allowedOrigins }));
  }

  const ownerJustSet = Object.values(plan).some((s) => ownerEnvVars.some((n) => n in s));
  const bootstrap = !inCi && (args.bootstrap || ownerJustSet);
  let link;
  if (bootstrap) {
    const { token, secret } = bootstrapToken();
    const gateway = 'api-gateway-worker';
    plan[gateway] = { ...plan[gateway], [BOOTSTRAP_SECRET]: secret };
    const apex = PRODUCTS[0].domains[env].apex;
    link = `${apex}/api/auth/owner-bootstrap?token=${token}`;
  }

  for (const [dir, secrets] of Object.entries(plan)) {
    console.log(`\n▸ setting ${Object.keys(secrets).join(', ')} on ${dir}`);
    wrangler(configs[dir].path, ['secret', 'bulk', '--env', env], {
      input: JSON.stringify(secrets),
    });
  }

  console.log('\nDeployed:');
  for (const p of PRODUCTS) console.log(`  ${p.name}: ${p.domains[env].apex}`);
  if (link) {
    console.log(
      `\nSign in once as the owner within 15 minutes, then register a passkey:\n  ${link}\n` +
        'The link works once. Another: pnpm run deploy -- --bootstrap'
    );
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(`\ndeploy: ${err.message}`);
    process.exit(1);
  });
}
