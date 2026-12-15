/**
 * migrate-local.mjs's skip predicate. A skip that should have been an apply leaves a database
 * missing a table, found much later, so every case asserts the number of applies.
 *
 * The run is a synthetic root (`MIGRATE_LOCAL_ROOT`) with a stub wrangler that logs its calls and
 * creates the sqlite files; a real wrangler would cost seconds and touch `.wrangler/state`. Two
 * workers, one owning two databases: realms that share one stamp file are the case that matters.
 * The scenarios run in order, each on the state the one before it left.
 */
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { REPO_ROOT } from '../../lib/repo-root.mjs';

const SUT = join(REPO_ROOT, 'scripts', 'db', 'migrate-local.mjs');
const FIX = mkdtempSync(join(tmpdir(), 'migrate-local-test-'));
const CALLS = join(FIX, 'calls.log');
afterAll(() => rmSync(FIX, { recursive: true, force: true }));

const database = (key, worker, local) => ({
  key,
  workerDir: worker,
  workerPath: `workers/${worker}`,
  migrationsDir: 'migrations',
  hasMigrations: true,
  local,
});

// Fails exactly the first invocation under WRANGLER_STUB_FAIL_ONCE, to exercise the one retry. It
// mirrors the measured miniflare flake: `connect ECONNREFUSED 127.0.0.1:<port>`.
const STUB = `#!/usr/bin/env bash
echo "$*" >> "$WRANGLER_CALLS"
db=$4
d1dir="$PWD/.wrangler/state/v3/d1/miniflare-D1DatabaseObject"
mkdir -p "$d1dir"
: > "$d1dir/$(printf '%s' "$db" | md5sum | cut -c1-32).sqlite"
: > "$d1dir/metadata.sqlite"
[ -n "\${WRANGLER_STUB_FAIL:-}" ] && exit 1
if [ -n "\${WRANGLER_STUB_FAIL_ONCE:-}" ] && [ ! -f "$WRANGLER_STUB_FAIL_ONCE" ]; then
  : > "$WRANGLER_STUB_FAIL_ONCE"
  echo "connect ECONNREFUSED 127.0.0.1:38625" >&2
  exit 1
fi
echo "No migrations to apply!"
`;

beforeAll(() => {
  for (const d of ['config', 'node_modules/.bin', 'node_modules/wrangler']) {
    mkdirSync(join(FIX, d), { recursive: true });
  }
  for (const w of ['alpha-worker', 'beta-worker']) {
    mkdirSync(join(FIX, 'workers', w, 'migrations'), { recursive: true });
  }
  writeFileSync(
    join(FIX, 'config/product-topology.json'),
    JSON.stringify({
      databases: [
        database('alpha-worker:A1', 'alpha-worker', 'alpha-one'),
        database('alpha-worker:A2', 'alpha-worker', 'alpha-two'),
        database('beta-worker:B1', 'beta-worker', 'beta-one'),
      ],
    })
  );
  writeFileSync(
    join(FIX, 'workers/alpha-worker/migrations/0001_a.sql'),
    'CREATE TABLE a (id INTEGER);\n'
  );
  writeFileSync(
    join(FIX, 'workers/beta-worker/migrations/0001_b.sql'),
    'CREATE TABLE b (id INTEGER);\n'
  );
  // A pinned wrangler version, so the fingerprint does not depend on the checkout's install.
  writeFileSync(
    join(FIX, 'node_modules/wrangler/package.json'),
    JSON.stringify({ name: 'wrangler', version: '0.0.0-test' })
  );
  writeFileSync(join(FIX, 'node_modules/.bin/wrangler'), STUB);
  chmodSync(join(FIX, 'node_modules/.bin/wrangler'), 0o755);
  writeFileSync(CALLS, '');
});

/** Runs the script; `out` is its combined output. */
function run(args = [], env = {}) {
  const r = spawnSync('node', [SUT, ...args], {
    encoding: 'utf8',
    env: { ...process.env, MIGRATE_LOCAL_ROOT: FIX, WRANGLER_CALLS: CALLS, ...env },
  });
  return { rc: r.status, out: `${r.stdout}\n${r.stderr}` };
}

/** Lines of `text` containing `needle`, as `grep -c` counts them. */
const count = (text, needle) => text.split('\n').filter((l) => l.includes(needle)).length;
/** Wrangler invocations so far, as `wc -l` counts the call log. */
const calls = () => readFileSync(CALLS, 'utf8').split('\n').length - 1;
const callsFor = (db) => count(readFileSync(CALLS, 'utf8'), db);
const resetCalls = () => writeFileSync(CALLS, '');
const forget = (worker) =>
  rmSync(join(FIX, 'workers', worker, '.wrangler'), { recursive: true, force: true });

describe('migrate-local: --verify before anything is stamped', () => {
  let r;
  beforeAll(() => {
    r = run(['--verify']);
  });
  it('exits 1', () => expect(r.rc).toBe(1));
  it('names all three databases', () => expect(count(r.out, '✗')).toBe(3));
  it('spawns no wrangler', () => expect(calls()).toBe(0));
});

describe('migrate-local: the first run', () => {
  let r;
  beforeAll(() => {
    r = run();
  });
  it('exits 0', () => expect(r.rc).toBe(0));
  it('applies all three databases', () => expect(calls()).toBe(3));
  it('reports 3 spawns', () => expect(count(r.out, '3 wrangler spawn')).toBe(1));
});

describe('migrate-local: the second run', () => {
  let r;
  beforeAll(() => {
    resetCalls();
    r = run();
  });
  it('exits 0', () => expect(r.rc).toBe(0));
  it('spawns no wrangler', () => expect(calls()).toBe(0));
  // The per-target marker: the summary line also says `up to date`.
  it('says all three are up to date', () => expect(count(r.out, '⏭')).toBe(3));
  it('is not silent about skipping', () => expect(count(r.out, 'nothing to do')).toBe(1));
});

describe('migrate-local: --verify once everything is stamped', () => {
  it('exits 0', () => expect(run(['--verify']).rc).toBe(0));
});

describe('migrate-local: a new migration file', () => {
  let r;
  beforeAll(() => {
    resetCalls();
    writeFileSync(
      join(FIX, 'workers/beta-worker/migrations/0002_b.sql'),
      'CREATE TABLE b2 (id INTEGER);\n'
    );
    r = run();
  });
  it('exits 0', () => expect(r.rc).toBe(0));
  it('applies exactly one database', () => expect(calls()).toBe(1));
  it('and it is the one whose migrations changed', () => expect(callsFor('beta-one')).toBe(1));
});

describe('migrate-local: a renamed migration', () => {
  it('re-applies', () => {
    resetCalls();
    const dir = join(FIX, 'workers/beta-worker/migrations');
    renameSync(join(dir, '0002_b.sql'), join(dir, '0002_renamed.sql'));
    run();
    expect(calls()).toBe(1);
  });
});

// The branch the sqlite count check exists for: state emptied while the stamp survives.
describe('migrate-local: missing local D1 files', () => {
  beforeAll(() => {
    resetCalls();
    const d1 = join(FIX, 'workers/alpha-worker/.wrangler/state/v3/d1/miniflare-D1DatabaseObject');
    for (const f of readdirSync(d1).filter((n) => n.endsWith('.sqlite'))) rmSync(join(d1, f));
    run();
  });
  it('re-apply that worker', () => expect(calls()).toBe(2));
  it('and leave the other worker alone', () => expect(callsFor('beta-one')).toBe(0));
});

describe('migrate-local: --force and --worker', () => {
  it('--force re-applies everything', () => {
    resetCalls();
    run(['--force']);
    expect(calls()).toBe(3);
  });

  describe('one --worker', () => {
    beforeAll(() => {
      resetCalls();
      run(['--worker', 'beta-worker', '--force']);
    });
    it('scopes the run', () => expect(calls()).toBe(1));
    it('picks the right one', () => expect(callsFor('beta-one')).toBe(1));
  });

  describe('--worker twice', () => {
    let r;
    beforeAll(() => {
      resetCalls();
      r = run(['--worker', 'alpha-worker', '--worker', 'beta-worker', '--force']);
    });
    it('runs both workers', () => expect(calls()).toBe(3));
    it('exits 0', () => expect(r.rc).toBe(0));
  });

  describe('one unknown --worker among two', () => {
    let r;
    beforeAll(() => {
      resetCalls();
      r = run(['--worker', 'beta-worker', '--worker', 'nope-worker', '--force']);
    });
    it('exits 1', () => expect(r.rc).toBe(1));
    it('applies nothing', () => expect(calls()).toBe(0));
    it('names the one it does not know', () =>
      expect(count(r.out, 'for worker "nope-worker"')).toBe(1));
    it('and not the one it does', () => expect(count(r.out, 'for worker "beta-worker"')).toBe(0));
  });
});

describe('migrate-local: a failed apply', () => {
  let failed;
  let verify;
  beforeAll(() => {
    resetCalls();
    forget('beta-worker');
    failed = run(['--worker', 'beta-worker'], { WRANGLER_STUB_FAIL: '1' });
    verify = run(['--worker', 'beta-worker', '--verify']);
  });
  it('exits non-zero', () => expect(failed.rc).toBe(1));
  it('leaves no stamp', () => expect(verify.rc).toBe(1));
});

describe('migrate-local: an unknown --worker', () => {
  it('exits 1', () => expect(run(['--worker', 'nope-worker']).rc).toBe(1));
});

// Wrangler can fail once with a miniflare ECONNREFUSED that a re-run clears; without the retry,
// that flake aborts a pre-flight that is deliberately fatal.
describe('migrate-local: a transient failure', () => {
  let r;
  let verify;
  beforeAll(() => {
    resetCalls();
    forget('beta-worker');
    r = run(['--worker', 'beta-worker'], { WRANGLER_STUB_FAIL_ONCE: join(FIX, 'failed-once') });
    verify = run(['--worker', 'beta-worker', '--verify']);
  });
  it('still exits 0', () => expect(r.rc).toBe(0));
  it('took exactly two attempts', () => expect(calls()).toBe(2));
  it('reports the retry', () => expect(count(r.out, 'retried once')).toBe(1));
  it('ends with the target stamped', () => expect(verify.rc).toBe(0));
});
