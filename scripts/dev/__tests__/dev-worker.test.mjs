import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Pins the argv `scripts/dev/dev-worker.mjs` hands `wrangler dev` for a dev
 * slot. Hermetic: a stub `wrangler` first on PATH records its arguments and
 * exits 0, so no worker starts; the wrangler.toml read is the real one.
 */

const REPO = join(process.cwd(), '..');
const SCRIPT = join(REPO, 'scripts', 'dev', 'dev-worker.mjs');
const fixtureRoot = mkdtempSync(join(tmpdir(), 'devworker-'));
const fakeBin = join(fixtureRoot, 'fakebin');
const argsFile = join(fixtureRoot, 'wrangler-args');
const envFile = join(fixtureRoot, 'wrangler-env');
mkdirSync(fakeBin, { recursive: true });
writeFileSync(
  join(fakeBin, 'wrangler'),
  '#!/bin/sh\nprintf \'%s\\n\' "$@" > "$STUB_ARGS"\nenv > "$STUB_ENV"\n',
  { mode: 0o755 }
);

afterAll(() => {
  rmSync(fixtureRoot, { recursive: true, force: true });
});

let lastStderr = '';

/** What the stub `wrangler` received from dev-worker.mjs run in `workers/<dir>`. */
function wranglerRun(dir, env = {}) {
  const base = { ...process.env };
  // An inherited registry, slot or secrets source from the shell running the
  // suite would change what is under test; the registry one makes dev-worker refuse.
  for (const key of [
    'WRANGLER_REGISTRY_PATH',
    'DEV_PORT_OFFSET',
    'DEV_SLOT',
    'STACK_PUBLIC_BASE',
    'DEV_BUNDLE_DIR',
  ]) {
    delete base[key];
  }
  rmSync(argsFile, { force: true });
  const result = spawnSync(process.execPath, [SCRIPT], {
    cwd: join(REPO, 'workers', dir),
    encoding: 'utf8',
    env: {
      ...base,
      PATH: `${fakeBin}:${process.env.PATH}`,
      STUB_ARGS: argsFile,
      STUB_ENV: envFile,
      XDG_CACHE_HOME: join(fixtureRoot, 'cache'),
      ...env,
    },
  });
  lastStderr = result.stderr;
  if (env.EXPECT_REFUSAL) return { status: result.status, args: [], childEnv: new Map() };
  expect(result.status, result.stderr).toBe(0);
  const childEnv = new Map(
    readFileSync(envFile, 'utf8')
      .split('\n')
      .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)])
  );
  return { args: readFileSync(argsFile, 'utf8').trimEnd().split('\n'), childEnv };
}

const wranglerArgs = (dir, env) => wranglerRun(dir, env).args;

describe('dev-worker.mjs', () => {
  it('hands the worker its dev slot as the DEV_SLOT var, and no port offset', () => {
    const args = wranglerArgs('notes-worker', { DEV_PORT_OFFSET: '1000' });
    expect(args).toContain('DEV_SLOT:1');
    expect(args[args.indexOf('DEV_SLOT:1') - 1]).toBe('--var');
    expect(args.filter((arg) => arg.startsWith('DEV_PORT_OFFSET'))).toEqual([]);
  });

  it('names slot 0 too, so a worker never has to guess', () => {
    const args = wranglerArgs('notes-worker');
    expect(args.slice(0, 3)).toEqual(['dev', '--persist-to', '.wrangler/state']);
    expect(args).toContain('DEV_SLOT:0');
  });

  it('shifts the port and the inspector port by the slot offset', () => {
    const plain = wranglerArgs('notes-worker');
    const shifted = wranglerArgs('notes-worker', { DEV_PORT_OFFSET: '2000' });
    const at = (args, flag) => Number(args[args.indexOf(flag) + 1]);
    expect(at(shifted, '--port')).toBe(at(plain, '--port') + 2000);
    expect(at(shifted, '--inspector-port')).toBe(at(plain, '--inspector-port') + 2000);
  });

  it('rewrites no [vars] on slot 0', () => {
    const args = wranglerArgs('api-gateway-worker');
    expect(args.filter((arg, i) => args[i - 1] === '--var')).toEqual(['DEV_SLOT:0']);
  });

  it('names no env file, so wrangler reads the worker’s .dev.vars', () => {
    const { args, childEnv } = wranglerRun('api-gateway-worker');
    expect(args).not.toContain('--env-file');
    expect(childEnv.get('WRANGLER_REGISTRY_PATH')).toBeTruthy();
  });

  it('warns when a worker that needs secrets has no .dev.vars, and still starts it', () => {
    const devVars = join(REPO, 'workers', 'notes-worker', '.dev.vars');
    wranglerRun('notes-worker');
    if (existsSync(devVars)) expect(lastStderr).not.toMatch(/no \.dev\.vars/);
    else expect(lastStderr).toMatch(/notes-worker: no \.dev\.vars.*dev:vars/);
    wranglerRun('notes-app-worker');
    expect(lastStderr).not.toMatch(/no \.dev\.vars/);
  });

  it('refuses a registry inherited from another worktree', () => {
    const refused = wranglerRun('notes-worker', {
      WRANGLER_REGISTRY_PATH: join(fixtureRoot, 'elsewhere'),
      EXPECT_REFUSAL: '1',
    });
    expect(refused.status).toBe(1);
    expect(lastStderr).toMatch(/different worktree/);
  });

  it('serves a bundle that is already built, under the worker’s own config', () => {
    const bundles = join(fixtureRoot, 'bundles');
    mkdirSync(join(bundles, 'notes-worker'), { recursive: true });
    writeFileSync(join(bundles, 'notes-worker', 'index.js.map'), '{}');
    writeFileSync(join(bundles, 'notes-worker', 'index.js'), 'export default {};');
    const args = wranglerArgs('notes-worker', { DEV_BUNDLE_DIR: bundles });
    expect(args.slice(0, 5)).toEqual([
      'dev',
      join(bundles, 'notes-worker', 'index.js'),
      '--no-bundle',
      '--config',
      join(REPO, 'workers', 'notes-worker', 'wrangler.toml'),
    ]);
    expect(args).toContain('--persist-to');
  });

  it('bundles from source a worker the bundle directory does not hold, and without the variable', () => {
    const bundles = join(fixtureRoot, 'bundles');
    for (const env of [{ DEV_BUNDLE_DIR: bundles }, {}]) {
      const args = wranglerArgs('api-gateway-worker', env);
      expect(args.slice(0, 2)).toEqual(['dev', '--persist-to']);
      expect(args).not.toContain('--no-bundle');
    }
  });

  it("hands the worker a stack's public base as a var, and names none without one", () => {
    const { args, childEnv } = wranglerRun('api-gateway-worker', {
      STACK_PUBLIC_BASE: '--pr-12.example.dev',
    });
    const at = args.indexOf('STACK_PUBLIC_BASE:--pr-12.example.dev');
    expect(args[at - 1]).toBe('--var');
    expect(args).toContain('DEV_SLOT:0');
    // The --var is the one source: wrangler would bind a same-named process.env value over it.
    expect(childEnv.has('STACK_PUBLIC_BASE')).toBe(false);

    const plain = wranglerArgs('api-gateway-worker');
    expect(plain.filter((arg) => arg.startsWith('STACK_PUBLIC_BASE'))).toEqual([]);
    // wrangler keeps an https Origin on the public host only when told the worker is served on
    // https; the default rewrites it to http.
    expect(args.slice(at + 1, at + 3)).toEqual(['--upstream-protocol', 'https']);
    expect(plain).not.toContain('--upstream-protocol');
    expect([...args.slice(0, at - 1), ...args.slice(at + 3)]).toEqual(plain);
  });

  it('refuses a base that is not one, and a base on a slot above 0', () => {
    const bad = wranglerRun('api-gateway-worker', {
      STACK_PUBLIC_BASE: '.example.dev',
      EXPECT_REFUSAL: '1',
    });
    expect(bad.status).toBe(2);
    expect(lastStderr).toMatch(/STACK_PUBLIC_BASE must look like/);

    const slotted = wranglerRun('api-gateway-worker', {
      STACK_PUBLIC_BASE: '--pr-12.example.dev',
      DEV_PORT_OFFSET: '1000',
      EXPECT_REFUSAL: '1',
    });
    expect(slotted.status).toBe(2);
    expect(lastStderr).toMatch(/slot-0 stack/);
  });
});
