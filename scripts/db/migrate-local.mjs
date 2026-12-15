#!/usr/bin/env node

/**
 * Applies every worker's D1 migrations to its local store, spawning nothing on the common path.
 * A content fingerprint in `.wrangler/state` replaces the diff that `wrangler d1 migrations apply`
 * makes, which costs about 12s of wrangler startup here.
 */

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** `MIGRATE_LOCAL_ROOT` points the tests at a synthetic repo root, so no test spawns wrangler. */
const ROOT =
  process.env.MIGRATE_LOCAL_ROOT ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TOPOLOGY = join(ROOT, 'config/product-topology.json');

/** Bumped only when the stamp shape changes: every stamp is then invalid. */
const STAMP_VERSION = 1;
const STAMP_FILE = '.wrangler/state/migrate-local.json';

/** Where miniflare keeps a persisted D1, relative to the worker's `--persist-to`. */
const D1_DIR = '.wrangler/state/v3/d1/miniflare-D1DatabaseObject';

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const opt = (name, fallback = null) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
};

const opts = (name) =>
  argv.flatMap((arg, i) =>
    arg === `--${name}` && argv[i + 1] && !argv[i + 1].startsWith('--') ? [argv[i + 1]] : []
  );

const FORCE = flag('force');
const VERIFY = flag('verify');
const JSON_OUT = flag('json');
const ONLY_WORKERS = opts('worker');
const LANES = Math.max(1, Number(opt('lanes', '4')));

/** Every local D1 target, from the topology that `topology:check` keeps current. */
function targets() {
  const topology = JSON.parse(readFileSync(TOPOLOGY, 'utf8'));
  return (topology.databases ?? [])
    .filter((d) => d.local && d.hasMigrations)
    .filter((d) => ONLY_WORKERS.length === 0 || ONLY_WORKERS.includes(d.workerDir))
    .map((d) => ({
      key: d.key,
      database: d.local,
      workerDir: d.workerDir,
      workerPath: join(ROOT, d.workerPath),
      migrationsDir: join(ROOT, d.workerPath, d.migrationsDir ?? 'migrations'),
    }));
}

// Not `d1_migrations` directly: `node:sqlite` is a release candidate, and miniflare is internal.

function wranglerVersion() {
  try {
    return JSON.parse(readFileSync(join(ROOT, 'node_modules/wrangler/package.json'), 'utf8'))
      .version;
  } catch {
    return 'unknown';
  }
}

const WRANGLER_VERSION = wranglerVersion();

/** sha256 over the migration set, filenames included, since the ledger is keyed by filename. */
function fingerprint(target) {
  if (!existsSync(target.migrationsDir)) return null;
  const files = readdirSync(target.migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const hash = createHash('sha256');
  hash.update(
    JSON.stringify({
      v: STAMP_VERSION,
      database: target.database,
      workerDir: target.workerDir,
      wrangler: WRANGLER_VERSION,
    })
  );
  for (const file of files) {
    hash.update(file);
    hash.update(
      createHash('sha256')
        .update(readFileSync(join(target.migrationsDir, file)))
        .digest()
    );
  }
  return { digest: hash.digest('hex'), count: files.length };
}

/**
 * The stamp claims the ledger holds every migration file. It lives in `.wrangler/state`, so a reset
 * deletes it with the data, and it hashes content, not mtimes, since a merge can add an older file.
 * Only a hand-edited ledger (`DELETE FROM d1_migrations`) is unsafe; `--force` clears it.
 */

const stampPath = (target) => join(target.workerPath, STAMP_FILE);

function readStamp(target) {
  try {
    const stamp = JSON.parse(readFileSync(stampPath(target), 'utf8'));
    return stamp.version === STAMP_VERSION ? stamp : null;
  } catch {
    return null;
  }
}

function writeStamp(target, entries) {
  const path = stampPath(target);
  mkdirSync(dirname(path), { recursive: true });
  const existing = readStamp(target) ?? { version: STAMP_VERSION, targets: {} };
  writeFileSync(
    path,
    `${JSON.stringify({ ...existing, targets: { ...existing.targets, ...entries } }, null, 2)}\n`
  );
}

/** Persisted D1 files for a worker, counted per worker since miniflare's file names are hashes. */
function persistedDatabases(target) {
  const dir = join(target.workerPath, D1_DIR);
  if (!existsSync(dir)) return 0;
  return readdirSync(dir).filter((f) => f.endsWith('.sqlite') && f !== 'metadata.sqlite').length;
}

/** The local wrangler binary, so the common path skips npx resolution. */
function wranglerCommand() {
  const local = join(ROOT, 'node_modules/.bin/wrangler');
  return existsSync(local) ? [local, []] : ['npx', ['wrangler']];
}

const [WRANGLER_BIN, WRANGLER_PREFIX] = wranglerCommand();

/** One apply, retried once for a transient miniflare socket error; a second failure is reported. */
async function applyWithRetry(target) {
  const first = await applyMigrations(target);
  if (first.ok) return first;
  const second = await applyMigrations(target);
  return {
    ...second,
    seconds: Math.round((first.seconds + second.seconds) * 10) / 10,
    retried: true,
    // Keeps both transcripts on a hard failure: the second can be a consequence of the first.
    output: second.ok ? second.output : `${first.output}\n--- retry ---\n${second.output}`,
  };
}

function applyMigrations(target) {
  return new Promise((resolve) => {
    const args = [
      ...WRANGLER_PREFIX,
      'd1',
      'migrations',
      'apply',
      target.database,
      '--local',
      '--persist-to',
      '.wrangler/state',
    ];
    const started = Date.now();
    execFile(
      WRANGLER_BIN,
      args,
      {
        cwd: target.workerPath,
        // `CI=true` answers wrangler's own confirmation prompt, so a local apply never waits on it.
        env: { ...process.env, CI: 'true' },
        maxBuffer: 16 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        resolve({
          ok: !error,
          seconds: Math.round((Date.now() - started) / 100) / 10,
          // Buffered, since lanes run concurrently and interleaved output is unreadable.
          output: `${stdout ?? ''}${stderr ?? ''}`.trimEnd(),
        });
      }
    );
  });
}

/** What each target needs: `{ target, fingerprint, reason }`; a null reason means skip. */
function plan(all) {
  return all.map((target) => {
    const fp = fingerprint(target);
    if (fp === null)
      return { target, fp, reason: `no migrations directory at ${target.migrationsDir}` };
    if (FORCE) return { target, fp, reason: '--force' };

    const stamp = readStamp(target)?.targets?.[target.database];
    if (!stamp) return { target, fp, reason: 'no stamp' };
    if (stamp.fingerprint !== fp.digest) return { target, fp, reason: 'migrations changed' };

    const owned = all.filter((t) => t.workerDir === target.workerDir).length;
    if (persistedDatabases(target) < owned) {
      return { target, fp, reason: 'local D1 files missing' };
    }
    return { target, fp, reason: null };
  });
}

/** Runs the work, one lane per worker; targets in a worker run in sequence (`metadata.sqlite`). */
async function run(work) {
  const byWorker = new Map();
  for (const item of work) {
    if (!byWorker.has(item.target.workerDir)) byWorker.set(item.target.workerDir, []);
    byWorker.get(item.target.workerDir).push(item);
  }

  const queue = [...byWorker.values()];
  const results = [];
  const worker = async () => {
    for (let lane = queue.shift(); lane; lane = queue.shift()) {
      const applied = {};
      for (const item of lane) {
        const outcome = await applyWithRetry(item.target);
        results.push({ ...item, ...outcome });
        if (!outcome.ok) break;
        applied[item.target.database] = {
          fingerprint: item.fp.digest,
          migrations: item.fp.count,
          appliedAt: new Date().toISOString(),
        };
      }
      // One write per worker after its lane: a stamp stays true even when a sibling database fails.
      if (Object.keys(applied).length > 0) writeStamp(lane[0].target, applied);
    }
  };

  await Promise.all(Array.from({ length: Math.min(LANES, queue.length) }, worker));
  return results;
}

const all = targets();

// A named worker with nothing to migrate is an error: the caller believes its database is ready.
const unknown = ONLY_WORKERS.filter((dir) => !all.some((target) => target.workerDir === dir));
for (const dir of unknown) {
  console.error(`[migrate-local] no local D1 database with migrations for worker "${dir}"`);
}
if (unknown.length > 0) process.exit(1);

if (all.length === 0) {
  console.error(
    '[migrate-local] no local D1 databases found — is config/product-topology.json current?'
  );
  process.exit(1);
}

const planned = plan(all);
const todo = planned.filter((p) => p.reason !== null && p.fp !== null);
const skipped = planned.filter((p) => p.reason === null);
const missing = planned.filter((p) => p.fp === null);

if (VERIFY) {
  // Asserts without spawning: a no-op rerun proved idempotence, not that anything was migrated.
  const unstamped = [...todo, ...missing];
  if (JSON_OUT) {
    console.log(
      JSON.stringify(
        {
          verified: skipped.length,
          unstamped: unstamped.map((u) => ({ database: u.target.database, reason: u.reason })),
        },
        null,
        2
      )
    );
  } else {
    for (const u of unstamped) console.error(`  ✗ ${u.target.database} — ${u.reason}`);
    console.log(
      unstamped.length === 0
        ? `[migrate-local] ✓ ${skipped.length} local database(s) migrated and stamped`
        : `[migrate-local] ${unstamped.length} of ${planned.length} local database(s) not migrated`
    );
  }
  process.exit(unstamped.length === 0 ? 0 : 1);
}

for (const m of missing) {
  console.warn(`[migrate-local] ! ${m.target.database} — ${m.reason}`);
}

const startedAt = Date.now();
const results = todo.length > 0 ? await run(todo) : [];
const elapsed = Math.round((Date.now() - startedAt) / 100) / 10;
const failed = results.filter((r) => !r.ok);

if (JSON_OUT) {
  console.log(
    JSON.stringify(
      {
        targets: planned.length,
        skipped: skipped.length,
        spawns: results.length,
        seconds: elapsed,
        failed: failed.map((f) => f.target.database),
      },
      null,
      2
    )
  );
} else {
  // Silent skips look like a broken script, so a skip is always reported.
  for (const s of skipped) {
    console.log(`  ⏭  ${s.target.database.padEnd(24)} up to date (${s.fp.count} migrations)`);
  }
  for (const r of results) {
    console.log(
      `  ${r.ok ? '✓' : '✗'}  ${r.target.database.padEnd(24)} ${r.reason} — ${r.seconds}s` +
        (r.retried ? ' (retried once — first attempt failed)' : '')
    );
    if (r.output && (!r.ok || process.env.MIGRATE_LOCAL_VERBOSE === '1')) {
      console.log(r.output.replace(/^/gm, '        '));
    }
  }
  console.log(
    `[migrate-local] ${planned.length} target(s) · ${skipped.length} up to date · ` +
      `${results.length} wrangler spawn(s) · ${elapsed}s`
  );
  if (skipped.length > 0 && results.length === 0) {
    console.log('[migrate-local] nothing to do — `--force` re-applies, `reset:local` starts over');
  }
}

if (failed.length > 0) {
  for (const f of failed) console.error(`[migrate-local] FAILED: ${f.target.database}`);
  process.exit(1);
}
