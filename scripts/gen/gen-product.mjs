#!/usr/bin/env node

/**
 * Scaffolds a product: its manifest entry, its SPA worker tree and the generated products barrel.
 * Ports are allocated, not passed: `--port` only pins them, and a re-run reuses the on-disk ports.
 * Usage: `pnpm gen:product -- --id metrics --name Metrics`. Products restrict sign-in by default.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  allocatePorts,
  DEFAULT_SCAFFOLD_MODE,
  deriveProductSpec,
  SCAFFOLD_MODES,
  renderProduct,
  renderProductsBarrel,
  scaffoldPlan,
  planFailures,
  d1Block,
  envOwnerVarLine,
  D1_ENVS,
  d1SectionPath,
  findBinding,
  insertAfterLastEntry,
  insertInterfaceMember,
  collectDependencyRanges,
  residualSteps,
} from '../../packages/product-manifest/dist/scaffold/index.js';
import {
  ROOT as REPO_ROOT,
  readAllWorkerConfigs,
  readWorkerConfig,
} from '../lib/wrangler-scan.mjs';
import { claimedPorts, reservedPortNumbers } from '../lib/ports.mjs';
import { workspaceRoots } from '../lib/workspace-roots.mjs';

const BARREL_PATH = 'packages/product-manifest/src/products/index.ts';
const HOSTS = ['workers-dev', 'custom-domain'];
const KNOWN_FLAGS = new Set([
  'id',
  'name',
  'mode',
  'host',
  'zone',
  'staging-zone',
  'owner-var',
  'port',
  'inspector-port',
  'vite-port',
  'root',
  'dry-run',
  'check',
  'force',
  'json',
  'sync-barrel',
  'self-check',
  'provision',
  'help',
]);

const GLYPH = {
  present: '✓',
  created: '＋',
  'would-create': '·',
  missing: '✗',
  drift: '⚠',
};

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    // pnpm forwards the `--` of `pnpm gen:product -- --id …`, the form every doc writes.
    if (a === '--') continue;
    if (!a.startsWith('--')) fail(`unexpected argument "${a}"`);
    const eq = a.indexOf('=');
    if (eq !== -1) {
      args[a.slice(2, eq)] = a.slice(eq + 1);
      continue;
    }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      args[key] = next;
      i++;
    } else {
      args[key] = true;
    }
  }
  for (const key of Object.keys(args)) {
    if (!KNOWN_FLAGS.has(key)) fail(`unknown flag --${key} (see --help)`);
  }
  return args;
}

function fail(message) {
  console.error(`✗ gen-product: ${message}`);
  process.exit(2);
}

const USAGE = `gen-product — scaffold a product's manifest entry, SPA worker, and barrel.

  --id <slug>          required. lowercase, e.g. "atlas"
  --name "<Name>"      required. human-facing
  --mode <mode>        ${SCAFFOLD_MODES.join(' | ')}   (default ${DEFAULT_SCAFFOLD_MODE})
                       no product may sign up openly
  --owner-var <NAME>   the owner allow-list's env var (default <ID>_OWNER_EMAILS)
  --host <host>        ${HOSTS.join(' | ')}   (default workers-dev)
                       custom-domain gives the product a WHOLE zone (apex + *.zone,
                       shared-domain cookie, base-domain rpID): a public product.
                       A private app keeps a host of its own (host-only cookie,
                       full-host rpID): scaffold it on workers-dev
  --zone <domain>      required for --host custom-domain
  --staging-zone <d>   override the derived sibling staging domain
  --port/--inspector-port/--vite-port   pin a port instead of allocating

  --dry-run --check --force --json --sync-barrel --root <dir>
  --provision          bind the realm's auth D1 store on the gateway, by name, and
                       type its owner var on the gateway Env; the first deploy
                       creates the databases
`;

/** Read a repo file, or null. */
const readOrNull = (root, relPath) => {
  const full = join(root, relPath);
  return existsSync(full) ? readFileSync(full, 'utf8') : null;
};

/** Entry slugs in a manifest directory (excluding its generated barrel). */
function barrelSlugs(root, dir) {
  const full = join(root, 'packages/product-manifest/src', dir);
  if (!existsSync(full)) return [];
  return readdirSync(full)
    .filter((f) => f.endsWith('.ts') && f !== 'index.ts')
    .map((f) => f.replace(/\.ts$/, ''))
    .sort();
}

/** Product slugs currently in src/products (excluding the generated barrel). */
const productSlugs = (root) => barrelSlugs(root, 'products');

function printPlan(entries, { json }) {
  if (json) {
    console.log(JSON.stringify({ files: entries }, null, 2));
    return;
  }
  for (const { path, action } of entries) {
    console.log(`  ${GLYPH[action]} ${action.padEnd(12)} ${path}`);
  }
}

/** The residual checklist: only steps that genuinely need a human (`residualSteps`). */
function printResidual(spec) {
  console.log(residualSteps(spec).join('\n'));
}

/**
 * Every range the workspaces declare, read from this repo even under `--root` (tmpdirs have none).
 * The product's own worker is left out, so a re-run reads what every other workspace says.
 */
export function liveDependencyRanges(workerDir) {
  const dirs = ['.', ...workspaceRoots(REPO_ROOT)].filter((dir) => dir !== `workers/${workerDir}`);
  const manifests = [];
  for (const dir of dirs) {
    const text = readOrNull(REPO_ROOT, join(dir, 'package.json'));
    if (text !== null) manifests.push(JSON.parse(text));
  }
  return collectDependencyRanges(manifests);
}

const GATEWAY_TOML = 'workers/api-gateway-worker/wrangler.toml';
const GATEWAY_ENV_TS = 'workers/api-gateway-worker/src/env.ts';

/**
 * Binds the realm's auth D1 store on the gateway in every env, by name alone: `wrangler deploy`
 * provisions each database on first deploy. Offline and idempotent: `findBinding` runs before
 * each write, so a re-run adds nothing.
 */
function provision(spec, { dryRun, check, json, root }) {
  const rows = [];
  const record = (target, action, detail) => rows.push({ target, action, detail });

  const tomlPath = join(root, GATEWAY_TOML);
  const original = readOrNull(root, GATEWAY_TOML);
  if (original === null) {
    record(GATEWAY_TOML, 'missing', 'cannot be read');
    return { rows, failed: true };
  }

  let toml = original;
  let inserted = 0;
  for (const env of D1_ENVS) {
    const section = d1SectionPath(env);
    if (findBinding(toml, section, spec.authDbBinding)) {
      record(`${GATEWAY_TOML} [${env}]`, 'present', spec.authDbBinding);
      continue;
    }
    if (check || dryRun) {
      record(`${GATEWAY_TOML} [${env}]`, check ? 'missing' : 'would-create', spec.authDbBinding);
      continue;
    }
    // Each env binds its own database: a remote `wrangler d1 execute` cannot reach production.
    const result = insertAfterLastEntry(
      toml,
      section,
      d1Block(spec.realm, spec.authDbBinding, env)
    );
    if (result.error) {
      record(`${GATEWAY_TOML} [${env}]`, 'missing', result.error);
      return { rows, failed: true };
    }
    toml = result.text;
    inserted++;
    record(`${GATEWAY_TOML} [${env}]`, 'created', spec.authDbBinding);
  }

  if (inserted > 0) {
    writeFileSync(tomlPath, toml);
    // Post-write invariant: re-scan the file and assert only the intended bindings were added.
    const violation = verifyGatewayToml(original, toml, tomlPath, spec, inserted);
    if (violation) {
      writeFileSync(tomlPath, original);
      record(GATEWAY_TOML, 'missing', `${violation} — reverted, nothing was changed`);
      return { rows, failed: true };
    }
  }

  const envTs = readOrNull(root, GATEWAY_ENV_TS);
  if (envTs === null) {
    record(GATEWAY_ENV_TS, 'missing', 'cannot be read');
  } else if (envTs.includes(`${spec.ownerVar}?:`) || envTs.includes(`${spec.ownerVar}:`)) {
    record(GATEWAY_ENV_TS, 'present', spec.ownerVar);
  } else if (check || dryRun) {
    record(GATEWAY_ENV_TS, check ? 'missing' : 'would-create', spec.ownerVar);
  } else {
    const result = insertInterfaceMember(
      envTs,
      'Env',
      envOwnerVarLine(spec.name, spec.ownerVar),
      /_OWNER_EMAILS?\??:\s*string;/
    );
    if (result.error) {
      record(GATEWAY_ENV_TS, 'missing', result.error);
    } else {
      writeFileSync(join(root, GATEWAY_ENV_TS), result.text);
      record(GATEWAY_ENV_TS, 'created', spec.ownerVar);
    }
  }

  if (json) {
    console.log(JSON.stringify({ provision: rows }, null, 2));
  } else {
    console.log('\nProvisioning:\n');
    for (const r of rows) {
      console.log(
        `  ${GLYPH[r.action] ?? '·'} ${r.action.padEnd(12)} ${r.target}${r.detail ? `  — ${r.detail}` : ''}`
      );
    }
  }

  const failed = rows.some((r) => r.action === 'missing');
  return { rows, failed };
}

/** Asserts the toml edit added exactly the bindings it meant to, and changed nothing else. */
function verifyGatewayToml(original, mutated, tomlPath, spec, expectedInserts) {
  const before = parseGatewayD1(original, tomlPath);
  const after = parseGatewayD1(mutated, tomlPath);
  if (!before || !after) return 'could not re-scan the mutated config';

  let added = 0;
  for (const env of D1_ENVS) {
    const b = before[env];
    const a = after[env];
    for (const bind of b) {
      const match = a.find((x) => x.binding === bind.binding);
      if (!match) return `[${env}] lost the ${bind.binding} binding`;
      if (
        match.databaseName !== bind.databaseName ||
        match.databaseId !== bind.databaseId ||
        match.migrationsDir !== bind.migrationsDir
      ) {
        return `[${env}] modified the pre-existing ${bind.binding} binding`;
      }
    }
    const news = a.filter((x) => !b.some((y) => y.binding === x.binding));
    if (news.length > 1) return `[${env}] added ${news.length} bindings, expected at most 1`;
    if (news.length === 1 && news[0].binding !== spec.authDbBinding) {
      return `[${env}] added ${news[0].binding}, expected ${spec.authDbBinding}`;
    }
    added += news.length;
  }
  if (added !== expectedInserts) {
    return `added ${added} bindings across all envs, expected ${expectedInserts}`;
  }
  return null;
}

/** The gateway's D1 bindings per env, read through the shared scanner. */
function parseGatewayD1(text, tomlPath) {
  const backup = readFileSync(tomlPath, 'utf8');
  try {
    writeFileSync(tomlPath, text);
    const cfg = readWorkerConfig('api-gateway-worker');
    return { local: cfg.d1.local, staging: cfg.d1.staging, production: cfg.d1.production };
  } catch {
    return null;
  } finally {
    writeFileSync(tomlPath, backup);
  }
}

/** Scaffold into a tmpdir and assert a re-run is a no-op. Not a pnpm script. */
function selfCheck() {
  const dir = mkdtempSync(join(tmpdir(), 'gen-product-'));
  const failures = [];
  try {
    mkdirSync(join(dir, 'packages/product-manifest/src/products'), { recursive: true });
    const argv = ['--id', 'zzprobe', '--name', 'ZZ Probe', '--host', 'workers-dev', '--root', dir];

    const { spec } = run(parseArgs(argv), { silent: true });
    // No --mode was given: the probe must come out restricted, never open.
    if (spec.mode !== DEFAULT_SCAFFOLD_MODE) {
      failures.push(`an omitted --mode scaffolded "${spec.mode}", not "${DEFAULT_SCAFFOLD_MODE}"`);
    }
    const { entries } = run(parseArgs([...argv, '--check']), { silent: true, exitOnFail: false });
    const bad = planFailures(entries);
    if (bad.length > 0) {
      failures.push(
        `re-run was not a no-op: ${bad.map((b) => `${b.action} ${b.path}`).join(', ')}`
      );
    }
  } catch (err) {
    failures.push(err instanceof Error ? err.message : String(err));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  if (failures.length > 0) {
    console.error('FAIL: gen-product self-check');
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log('gen-product self-check passed (scaffold → --check round-trip is a no-op).');
}

function run(args, { silent = false, exitOnFail = true } = {}) {
  const root = typeof args.root === 'string' ? args.root : REPO_ROOT;
  const mode = args.check ? 'check' : args['dry-run'] ? 'dry-run' : 'write';

  const id = args.id;
  const name = args.name;
  if (!id || typeof id !== 'string') fail('--id is required (kebab-case, e.g. "my-app")');
  if (!name || typeof name !== 'string') fail('--name "Human Name" is required');

  // An omitted --mode reaches deriveProductSpec as undefined, which applies the
  // package's default, so the CLI and the package cannot disagree about it.
  const accessMode = args.mode;
  const host = args.host ?? 'workers-dev';
  if (accessMode !== undefined && !SCAFFOLD_MODES.includes(accessMode)) {
    fail(`--mode must be one of ${SCAFFOLD_MODES.join('|')} — no product may sign up openly`);
  }
  if (!HOSTS.includes(host)) fail(`--host must be one of ${HOSTS.join('|')}`);

  const workerDir = `${id}-app-worker`;

  // Idempotence: a product that already exists keeps the ports it already has,
  // so a re-run cannot stride past itself onto a third, wrong triple.
  const isRealRoot = root === REPO_ROOT;
  const configs = isRealRoot ? readAllWorkerConfigs() : {};
  const claimed = isRealRoot
    ? claimedPorts(configs, { exclude: [workerDir] })
    : { worker: [], inspector: [], vite: [] };
  const own = isRealRoot ? (claimedPorts(configs).byDir[workerDir] ?? {}) : {};

  const numeric = (flag) => (args[flag] === undefined ? undefined : Number(args[flag]));
  const ports = allocatePorts(claimed, {
    // Numbers, not records: allocatePorts takes `readonly number[]`, and it is
    // JS calling a built dist, so passing objects would type-check nowhere and
    // would silently stop excluding every reserved port.
    reserved: reservedPortNumbers(),
    existing: {
      ...(typeof own.worker === 'number' ? { worker: own.worker } : {}),
      ...(typeof own.inspector === 'number' ? { inspector: own.inspector } : {}),
      ...(typeof own.vite === 'number' ? { vite: own.vite } : {}),
    },
    pinned: {
      ...(numeric('port') ? { worker: numeric('port') } : {}),
      ...(numeric('inspector-port') ? { inspector: numeric('inspector-port') } : {}),
      ...(numeric('vite-port') ? { vite: numeric('vite-port') } : {}),
    },
  });

  let spec;
  try {
    spec = deriveProductSpec({
      id,
      name,
      mode: accessMode,
      host,
      zone: typeof args.zone === 'string' ? args.zone : undefined,
      stagingZone: typeof args['staging-zone'] === 'string' ? args['staging-zone'] : undefined,
      ownerVar: typeof args['owner-var'] === 'string' ? args['owner-var'] : undefined,
      ports,
    });
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  }

  const rendered = renderProduct(spec, { dependencyRanges: liveDependencyRanges(workerDir) });
  // The barrel is regenerated from the directory listing plus this product, so
  // it is correct whether or not the product file exists yet.
  const slugs = [...new Set([...productSlugs(root), spec.id])];
  rendered.set(BARREL_PATH, renderProductsBarrel(slugs));

  const onDisk = new Map([...rendered.keys()].map((p) => [p, readOrNull(root, p)]));
  const entries = scaffoldPlan(rendered, onDisk, mode);

  if (mode === 'write') {
    for (const entry of entries) {
      // The barrel is fully generated, so its drift is staleness. Other files are starting points
      // the product edits, so their drift is skipped unless `--force`.
      const owned = entry.path === BARREL_PATH;
      if (entry.action === 'drift' && !args.force && !owned) continue;
      if (entry.action === 'present') continue;
      const full = join(root, entry.path);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, rendered.get(entry.path));
      if (entry.action === 'drift') entry.action = 'created';
    }
  }

  if (!silent) {
    console.log(
      `\ngen-product — ${spec.name} (${spec.id}), ports ${ports.worker}/${ports.inspector}/${ports.vite}\n`
    );
    printPlan(entries, { json: Boolean(args.json) });

    const drifted = entries.filter((e) => e.action === 'drift');
    if (drifted.length > 0 && mode === 'write') {
      console.log(
        `\n${drifted.length} file(s) already exist with different contents and were NOT touched.` +
          `\nRe-run with --force to overwrite them.`
      );
    }
    if (mode === 'write') printResidual(spec);
  }

  const failures = planFailures(entries);
  if (exitOnFail && mode === 'check' && failures.length > 0) {
    if (!silent) {
      console.error(`\n✗ ${failures.length} file(s) missing or drifted.`);
    }
    process.exit(1);
  }
  return { entries, spec };
}

/** The generated barrel: a pure render of the manifest's products directory listing. */
const BARRELS = [{ dir: 'products', render: renderProductsBarrel, noun: 'products' }];

/** Regenerate only the barrel (products/index.ts) from its listing. */
function syncBarrel(args) {
  const root = typeof args.root === 'string' ? args.root : REPO_ROOT;
  let stale = false;
  for (const { dir, render, noun } of BARRELS) {
    const relPath = `packages/product-manifest/src/${dir}/index.ts`;
    const slugs = barrelSlugs(root, dir);
    const contents = render(slugs);
    if (readOrNull(root, relPath) === contents) {
      console.log(`${relPath} is in sync (${slugs.length} ${noun}).`);
    } else if (args.check) {
      console.error(`${relPath} is out of sync with the files in src/${dir}.`);
      stale = true;
    } else {
      mkdirSync(dirname(join(root, relPath)), { recursive: true });
      writeFileSync(join(root, relPath), contents);
      console.log(`Wrote ${relPath} (${slugs.length} ${noun}).`);
    }
  }
  if (stale) {
    console.error('Fix: run `pnpm gen:product -- --sync-barrel` and commit it.');
    process.exit(1);
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(USAGE);
    return;
  }
  if (args['self-check']) {
    selfCheck();
    return;
  }
  if (args['sync-barrel']) {
    syncBarrel(args);
    return;
  }
  if (args.provision) {
    // `--provision` is additive: scaffold first so the manifest entry exists, then bind the store.
    const { entries, spec } = run(args, { exitOnFail: false });
    const { failed } = provision(spec, {
      dryRun: Boolean(args['dry-run']),
      check: Boolean(args.check),
      json: Boolean(args.json),
      root: typeof args.root === 'string' ? args.root : REPO_ROOT,
    });
    if (failed || (args.check && planFailures(entries).length > 0)) process.exit(1);
    return;
  }
  run(args);
}

// Only run when invoked directly, so the pure helpers stay importable.
if (process.argv[1] && process.argv[1].endsWith('gen-product.mjs')) {
  main();
}
