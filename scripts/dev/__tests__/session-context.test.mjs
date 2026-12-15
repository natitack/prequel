import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { basename, join } from 'node:path';

/**
 * Pins the three SessionStart branches of `scripts/dev/session-context.sh`: worktree provisioning,
 * the hooks-path sub-branch and the dev-slot scan. The worktree-only branches are unreachable from
 * a CI main checkout, so the suite drives the `SESSION_CONTEXT_FIXTURE_ROOT` and
 * `SESSION_CONTEXT_FAKE_DEV_PORTS` seams, which exist for this suite alone.
 */

/**
 * Identity comes from a private repo: a throwaway `git init` is a main checkout by construction,
 * so no environment seam is needed. A real-checkout identity would pass in CI and fail for agents.
 * Cases 1-4 stay on `cwd: REPO`: a relative `core.hooksPath` resolves from the hook's cwd, and the
 * transcript read needs a `scripts/` tree the seed lacks.
 */

const REPO = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  encoding: 'utf8',
}).trim();
const SCRIPT = join(REPO, 'scripts', 'dev', 'session-context.sh');
const GIT_DIR = execFileSync('git', ['rev-parse', '--absolute-git-dir'], {
  encoding: 'utf8',
}).trim();

const fixtureRoot = mkdtempSync(join(tmpdir(), 'sc-pin-'));
const UNPROV = join(fixtureRoot, 'unprovisioned');
const PROV = join(fixtureRoot, 'provisioned');
const STALE = join(fixtureRoot, 'stale-dist');
// The machine's half of provisioning: a home directory and a PATH of its own.
const MACHINE = join(fixtureRoot, 'machine');
const MACHINE_ENV = {
  HOME: join(MACHINE, 'home'),
  PATH: `${join(MACHINE, 'bin')}:${process.env.PATH}`,
};

// The private checkout and one linked worktree of it, as siblings of the fixtures: nested, the
// `.git` pointers would make `WT_ROOTS[0]` a prefix of everything. Git refuses one branch in two
// worktrees, so the `wt_label`s differ by construction.
const SEED = join(fixtureRoot, 'seed');
const SEED_WT = join(fixtureRoot, 'seed-wt');
const SEED_BRANCH = 'sc-pin-wt';
const SEED_LABEL = `${basename(SEED)} (main)`;
const SEED_WT_LABEL = `${basename(SEED_WT)} (${SEED_BRANCH})`;

/** The skeleton both fixtures share: worktree pointer + topology. */
function buildSkeleton(dir) {
  mkdirSync(join(dir, 'config'), { recursive: true });
  // A `.git` file pointing at the real git dir, so hooks-path resolution has something to read.
  writeFileSync(join(dir, '.git'), `gitdir: ${GIT_DIR}\n`);
  cpSync(
    join(REPO, 'config', 'product-topology.json'),
    join(dir, 'config', 'product-topology.json')
  );
}

/** The four provisioning targets the hook checks, created or not. */
function buildFixture(dir, { provisioned }) {
  buildSkeleton(dir);
  if (!provisioned) return;
  mkdirSync(join(dir, 'node_modules'), { recursive: true });
  mkdirSync(join(dir, 'packages', 'shared', 'dist'), { recursive: true });
  mkdirSync(join(dir, '.husky', '_'), { recursive: true });
  writeFileSync(join(dir, '.husky', '_', 'pre-commit'), '#!/bin/sh\n');
  chmodSync(join(dir, '.husky', '_', 'pre-commit'), 0o755);
}

/**
 * git inside the seed, with `-c user.*` identity: a CI runner may have no global identity, and a
 * failure names the git call that broke.
 */
function seedGit(args, cwd = SEED) {
  const r = spawnSync(
    'git',
    ['-c', 'user.name=sc-pin', '-c', 'user.email=sc-pin@example.invalid', ...args],
    { cwd, encoding: 'utf8' }
  );
  if (r.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed (${r.status}): ${(r.stderr ?? '').trim()}`);
  }
  return (r.stdout ?? '').trim();
}

/**
 * The checkout and a linked worktree on `-b <branch>`, since a detached HEAD prints as `HEAD`.
 * No topology file: planting one would start a real `ss` sweep for cases that never assert it.
 */
function buildSeedRepo() {
  mkdirSync(SEED, { recursive: true });
  seedGit(['init', '--quiet', '--initial-branch=main']);
  seedGit(['commit', '--quiet', '--allow-empty', '-m', 'seed']);
  seedGit(['worktree', 'add', '-b', SEED_BRANCH, SEED_WT, 'HEAD']);
}

// A live process in the seed's linked worktree, so the hook finds the dev-port holder through
// `/proc/<pid>/cwd`. Spawned once, read by cases 5 and 9.
let holderProc = null;

beforeAll(() => {
  mkdirSync(join(MACHINE, 'home'), { recursive: true });
  mkdirSync(join(MACHINE, 'bin'));
  buildFixture(UNPROV, { provisioned: false });
  buildFixture(PROV, { provisioned: true });
  buildFixture(STALE, { provisioned: true });
  mkdirSync(join(STALE, 'packages', 'shared', 'src'), { recursive: true });
  writeFileSync(join(STALE, 'packages', 'shared', 'dist', 'index.js'), '');
  writeFileSync(join(STALE, 'packages', 'shared', 'src', 'index.ts'), '');
  utimesSync(join(STALE, 'packages', 'shared', 'dist', 'index.js'), 1e9, 1e9);
  buildSeedRepo();
  holderProc = spawn('sleep', ['300'], { cwd: SEED_WT, detached: true, stdio: 'ignore' });
  holderProc.unref();
  if (!holderProc.pid) throw new Error('could not spawn the dev-port holder');
});

afterAll(() => {
  if (holderProc?.pid) {
    try {
      process.kill(holderProc.pid);
    } catch {
      // already gone
    }
  }
  // Teardown is the seed's root: its worktree registration lives in the seed's own `.git`.
  rmSync(fixtureRoot, { recursive: true, force: true });
});

/** The load stretch for the hook's clocks: at least 1, at most 2.4, under the 30 s test timeout. */
const loadFactor = () => Math.min(2.4, Math.max(1, loadavg()[0] / availableParallelism()));

const HOOK_BUDGET_MS = 10 * 1000;

const describeRun = (r) =>
  `hook exited ${r.code}${r.signal === null ? '' : ` (${r.signal})`} after ${r.ms}ms at load factor ${r.factor.toFixed(2)}\nstdout: ${r.stdout}\nstderr: ${r.stderr}`;

/**
 * Spawn the hook and return its parsed envelope and wall-clock ms. `cwd` defaults to this repo,
 * which only the fixture-seam cases may use: identity cases pass a seed.
 */
function runHook({ env = {}, cwd = REPO } = {}) {
  const factor = loadFactor();
  const t0 = Date.now();
  const res = spawnSync('bash', [SCRIPT], {
    cwd,
    encoding: 'utf8',
    timeout: Math.round(HOOK_BUDGET_MS * factor),
    env: {
      ...process.env,
      CLAUDE_CODE_SESSION_ID: '',
      SESSION_CONTEXT_TRANSCRIPT_ROOT: join(fixtureRoot, 'no-transcripts'),
      ...env,
    },
  });
  return {
    ms: Date.now() - t0,
    factor,
    code: res.status ?? -1,
    signal: res.signal ?? null,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
  };
}

function ctxOf(r) {
  try {
    return JSON.parse(r.stdout).hookSpecificOutput.additionalContext;
  } catch {
    throw new Error(`the hook printed no envelope — ${describeRun(r)}`);
  }
}

/** A worker port the hook scans, read from the topology the fixtures copy. */
const HELD_PORT = JSON.parse(readFileSync(join(REPO, 'config', 'product-topology.json'), 'utf8'))
  .ports.workers[0];

const fakePortRecord = () =>
  `LISTEN 0 128 0.0.0.0:${HELD_PORT} 0.0.0.0:* users:(("node",pid=${holderProc.pid},fd=20))`;

/** Asserts the hook's 10 s budget, stretched by the load the run started under. */
function expectWithinBudget(r) {
  expect(r.code, describeRun(r)).toBe(0);
  expect(r.ms, describeRun(r)).toBeLessThan(Math.round(HOOK_BUDGET_MS * 0.8 * r.factor));
}

describe('session-context.sh — provisioning and dev ports', () => {
  it('warns when the worktree is unprovisioned (the red)', () => {
    const r = runHook({ env: { SESSION_CONTEXT_FIXTURE_ROOT: UNPROV } });
    expectWithinBudget(r);
    const ctx = ctxOf(r);
    expect(ctx).toContain('NOT PROVISIONED — missing:');
    expect(ctx).toContain('node_modules');
  });

  describe('how the last provisioning run ended', () => {
    const cache = join(fixtureRoot, 'init-cache');
    const dir = join(cache, 'prequel', 'worktree-init');
    const env = { SESSION_CONTEXT_FIXTURE_ROOT: UNPROV, XDG_CACHE_HOME: cache, ...MACHINE_ENV };
    const status = (text) => {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'unprovisioned.status'), `${text}\n`);
    };
    const lockOf = () =>
      join(
        dir,
        `${spawnSync('bash', ['-c', 'printf %s "$1" | md5sum | cut -c1-12', '_', UNPROV], { encoding: 'utf8' }).stdout.trim()}.lock`
      );

    it('says a background run is still installing the tree, instead of calling it unprovisioned', () => {
      status('running deps');
      const held = spawnSync(
        'bash',
        ['-c', 'exec 9>"$1"; flock 9; bash "$2"', '_', lockOf(), SCRIPT],
        {
          cwd: REPO,
          encoding: 'utf8',
          env: {
            ...process.env,
            CLAUDE_CODE_SESSION_ID: '',
            SESSION_CONTEXT_TRANSCRIPT_ROOT: join(fixtureRoot, 'no-transcripts'),
            ...env,
          },
        }
      );
      const ctx = ctxOf(held);
      expect(ctx).toContain('PROVISIONING IN PROGRESS (step: deps)');
      expect(ctx).toContain('pnpm run worktree:init');
      expect(ctx).not.toContain('NOT PROVISIONED');
    });

    it('calls a run that died mid-step interrupted, since nothing holds its lock', () => {
      status('running deps');
      const ctx = ctxOf(runHook({ env }));
      expect(ctx).toContain('The last provisioning run here failed deps (interrupted)');
      expect(ctx).toContain('NOT PROVISIONED');
    });

    it('names the step a run failed at', () => {
      status('failed build (exit 6)');
      expect(ctxOf(runHook({ env }))).toContain(
        'The last provisioning run here failed build (exit 6)'
      );
    });

    it('says nothing about a run that ended ok', () => {
      status('ok');
      expect(ctxOf(runHook({ env }))).not.toMatch(/PROVISIONING IN PROGRESS|provisioning run here/);
    });
  });

  it('names what is missing, and asks for no secrets manager', () => {
    const r = runHook({
      env: { SESSION_CONTEXT_FIXTURE_ROOT: UNPROV, HOME: join(MACHINE, 'no-home') },
    });
    expectWithinBudget(r);
    expect(ctxOf(r)).toMatch(/NOT PROVISIONED — missing:.*node_modules/);
    expect(ctxOf(r)).not.toMatch(/env\.tpl|op CLI|token/);
  });

  it('is silent about provisioning when everything is present', () => {
    const r = runHook({ env: { SESSION_CONTEXT_FIXTURE_ROOT: PROV, ...MACHINE_ENV } });
    expectWithinBudget(r);
    expect(ctxOf(r)).not.toContain('NOT PROVISIONED');
    expect(ctxOf(r)).not.toContain('older than its source');
  });

  it('warns when a built package dist is older than its source', () => {
    const r = runHook({ env: { SESSION_CONTEXT_FIXTURE_ROOT: STALE, ...MACHINE_ENV } });
    expectWithinBudget(r);
    expect(ctxOf(r)).toContain(
      'Built dist/ is older than its source: @workers/shared (packages/shared/src/index.ts is newer)'
    );
  });

  it('warns when git hooks resolve outside this worktree', () => {
    const r = runHook({ env: { SESSION_CONTEXT_FIXTURE_ROOT: UNPROV } });
    expectWithinBudget(r);
    // A relative `core.hooksPath` resolves in the real checkout's `.husky/_`, not the fixture's.
    expect(ctxOf(r)).toContain('git hooks here resolve to');
  });

  it('says nothing about dev ports when no slot is held (absence pin)', () => {
    const r = runHook({
      env: { SESSION_CONTEXT_FIXTURE_ROOT: UNPROV, SESSION_CONTEXT_FAKE_DEV_PORTS: '' },
    });
    expectWithinBudget(r);
    const ctx = ctxOf(r);
    expect(ctx).not.toContain('Dev ports held');
    expect(ctx).not.toContain('Dev stack running');
  });

  it('reports dev ports held by another worktree (fake ss record)', () => {
    // From the seed, so `wt_owner_of_path` resolves the holder against the seed's one worktree.
    // The fixture seam points topology and provisioning at `UNPROV`, never at `WT_ROOTS`.
    const r = runHook({
      cwd: SEED,
      env: {
        SESSION_CONTEXT_FIXTURE_ROOT: UNPROV,
        SESSION_CONTEXT_FAKE_DEV_PORTS: fakePortRecord(),
      },
    });
    expectWithinBudget(r);
    expect(ctxOf(r)).toContain(`Dev ports held by ${SEED_WT_LABEL}`);
  });

  it('says the stack is running HERE when the holder is this worktree', () => {
    // The other side of the label comparison above: a holder inside the hook's own worktree.
    const r = runHook({
      cwd: SEED_WT,
      env: {
        SESSION_CONTEXT_FIXTURE_ROOT: PROV,
        SESSION_CONTEXT_FAKE_DEV_PORTS: fakePortRecord(),
      },
    });
    expectWithinBudget(r);
    const ctx = ctxOf(r);
    expect(ctx).toContain('Dev stack running here.');
    expect(ctx).not.toContain('Dev ports held by');
  });

  it('names a linked worktree and its branch (identity pin)', () => {
    const r = runHook({ cwd: SEED_WT });
    expectWithinBudget(r);
    const ctx = ctxOf(r);
    expect(ctx).toMatch(new RegExp(`Worktree '${basename(SEED_WT)}' on ${SEED_BRANCH}`));
    expect(ctx).not.toContain('MAIN CHECKOUT');
  });

  it('says MAIN CHECKOUT, and how many worktrees share it, from its own main worktree', () => {
    // `cwd: SEED`, not this file's tree, which passes in CI and fails for every agent.
    const r = runHook({ cwd: SEED });
    expectWithinBudget(r);
    const ctx = ctxOf(r);
    expect(ctx).toContain(`MAIN CHECKOUT (${SEED_LABEL})`);
    expect(ctx).toContain('1 agent worktree(s) exist alongside it');
    expect(ctx).not.toMatch(/^Worktree '/m);
  });
});

describe('session-context.sh — what provisioned the container and the main checkout', () => {
  const state = join(fixtureRoot, 'container-state');
  const record = (text) => {
    mkdirSync(state, { recursive: true });
    writeFileSync(join(state, 'status'), `${text}\n`);
  };
  const run = (extra = {}) =>
    ctxOf(runHook({ cwd: SEED_WT, env: { PREQUEL_CONTAINER_STATE: state, ...extra } }));

  // Matches the two lines by name: "container" alone also matches the Dockerfile path.
  const CONTAINER_LINES = /CONTAINER IS STILL PROVISIONING|container's own provisioning/;

  it('says nothing where the container never recorded a run, or recorded one that ended ok', () => {
    expect(run({ PREQUEL_CONTAINER_STATE: join(fixtureRoot, 'no-container') })).not.toMatch(
      CONTAINER_LINES
    );
    record('ok');
    expect(run()).not.toMatch(CONTAINER_LINES);
  });

  it('names the hook the container failed at, the log, and the repair', () => {
    record('failed post-create (exit 127)');
    const ctx = run();
    expect(ctx).toContain("This container's own provisioning failed post-create (exit 127)");
    expect(ctx).toContain(join(state, 'log'));
    expect(ctx).toContain('bash .devcontainer/post-create.sh --force');
  });

  it('calls a run nothing holds the lock of interrupted', () => {
    record('running post-create');
    writeFileSync(join(state, 'lock'), '');
    expect(run()).toContain("This container's own provisioning failed post-create (interrupted)");
  });

  it('says the container is still provisioning while its lock is held', () => {
    record('running post-create');
    const held = spawnSync(
      'bash',
      ['-c', 'exec 9>"$1"; flock 9; bash "$2"', '_', join(state, 'lock'), SCRIPT],
      {
        cwd: SEED_WT,
        encoding: 'utf8',
        env: {
          ...process.env,
          CLAUDE_CODE_SESSION_ID: '',
          SESSION_CONTEXT_TRANSCRIPT_ROOT: join(fixtureRoot, 'no-transcripts'),
          PREQUEL_CONTAINER_STATE: state,
        },
      }
    );
    const ctx = ctxOf(held);
    expect(ctx).toContain('THE CONTAINER IS STILL PROVISIONING ITSELF (step: post-create)');
    expect(ctx).not.toContain("This container's own provisioning failed");
  });

  it('reports a provisioning run of the main checkout that was killed', () => {
    const cache = join(fixtureRoot, 'main-cache');
    const dir = join(cache, 'prequel', 'worktree-init');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${basename(SEED)}.status`), 'running deps\n');
    const env = {
      XDG_CACHE_HOME: cache,
      PREQUEL_CONTAINER_STATE: join(fixtureRoot, 'no-container'),
    };
    expect(ctxOf(runHook({ cwd: SEED, env }))).toContain(
      'The last provisioning run of the main checkout failed deps (interrupted)'
    );
    writeFileSync(join(dir, `${basename(SEED)}.status`), 'ok\n');
    expect(ctxOf(runHook({ cwd: SEED, env }))).not.toContain('provisioning run of the main');
  });
});
