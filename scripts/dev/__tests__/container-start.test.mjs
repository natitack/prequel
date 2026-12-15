import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Pins what the dev container's command does before `sleep infinity`: it clears stale editor
 * state, runs the two lifecycle hooks in the background under one lock, and records how that
 * ended, without ever failing or blocking the command. The hooks directory, home and state
 * directory are seams, so the stub hooks install nothing and need no root.
 */

const REPO = join(process.cwd(), '..');
const SCRIPT = join(REPO, '.devcontainer', 'container-start.sh');

let root;
let home;
let hooks;
let state;
let record;

function stub(name, body) {
  writeFileSync(join(hooks, `${name}.sh`), `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(join(hooks, `${name}.sh`), 0o755);
}

function env(extra = {}) {
  return {
    ...process.env,
    HOME: home,
    CONTAINER_START_HOME: home,
    CONTAINER_START_HOOKS: hooks,
    CONTAINER_START_DOCKER_INIT: join(root, 'no-docker-init'),
    PREQUEL_CONTAINER_STATE: state,
    RECORD: record,
    ...extra,
  };
}

function start() {
  return spawnSync('bash', [SCRIPT], { encoding: 'utf8', env: env(), timeout: 10_000 });
}

const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8').trim() : '');

/** The hooks run detached, so the status settles a moment after the command returns. */
async function settled() {
  for (let i = 0; i < 100; i++) {
    const status = read(join(state, 'status'));
    if (status && !status.startsWith('running')) return status;
    await new Promise((r) => setTimeout(r, 50));
  }
  return read(join(state, 'status'));
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'container-start-'));
  home = join(root, 'home');
  hooks = join(root, 'hooks');
  state = join(root, 'state');
  record = join(root, 'record');
  mkdirSync(home);
  mkdirSync(hooks);
  stub('post-create', 'echo post-create >>"$RECORD"');
  stub('post-start', 'echo post-start >>"$RECORD"');
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('container-start.sh', () => {
  it('runs post-create, then post-start, and records that the run ended ok', async () => {
    const res = start();
    expect(res.status).toBe(0);
    expect(await settled()).toBe('ok');
    expect(read(record)).toBe('post-create\npost-start');
    expect(read(join(state, 'log'))).toContain('==> post-start.sh');
  });

  it('removes the server state an editor left on the volume by an earlier container', async () => {
    const stale = join(home, '.local', 'share', 'zed', 'server_state', 'workspace-9');
    mkdirSync(stale, { recursive: true });
    writeFileSync(join(stale, 'server.pid'), '99\n');
    mkdirSync(join(home, '.local', 'share', 'zed', 'logs'), { recursive: true });

    expect(start().status).toBe(0);
    await settled();
    expect(existsSync(join(home, '.local', 'share', 'zed', 'server_state'))).toBe(false);
    expect(existsSync(join(home, '.local', 'share', 'zed', 'logs'))).toBe(true);
  });

  it('records the hook that failed, stops there, and still exits 0', async () => {
    stub('post-create', 'echo post-create >>"$RECORD"; exit 3');
    expect(start().status).toBe(0);
    expect(await settled()).toBe('failed post-create (exit 3)');
    expect(read(record)).toBe('post-create');
  });

  it('records a hook that is not there as failed, and still exits 0', async () => {
    rmSync(join(hooks, 'post-start.sh'));
    expect(start().status).toBe(0);
    expect(await settled()).toBe('failed post-start (exit 127)');
  });

  it('tells each hook the lock is held, and leaves no child of a hook holding it', async () => {
    stub(
      'post-start',
      'echo "locked=${PREQUEL_CONTAINER_LOCKED:-}" >>"$RECORD"; sleep 20 & echo $! >"$RECORD.pid"'
    );
    expect(start().status).toBe(0);
    expect(await settled()).toBe('ok');
    expect(read(record)).toContain('locked=1');
    const free = spawnSync('bash', ['-c', 'flock -n "$1" true', '_', join(state, 'lock')]);
    expect(free.status).toBe(0);
    process.kill(Number(read(`${record}.pid`)));
  });

  it('gives the hooks the environment devcontainer.json would have, when the editor did not', () => {
    const script = readFileSync(SCRIPT, 'utf8');
    const config = readFileSync(join(REPO, '.devcontainer', 'devcontainer.json'), 'utf8');
    for (const [name, path] of [
      ['BASH_ENV', '.devcontainer/bash-env.sh'],
      ['pnpm_config_store_dir', '.pnpm-store'],
      ['npm_config_store_dir', '.pnpm-store'],
    ]) {
      expect(config).toContain(`"${name}": "\${containerWorkspaceFolder}/${path}"`);
      expect(script).toContain(`export ${name}="\${${name}:-$CHECKOUT/${path}}"`);
    }
  });
});

describe('the hooks, run by the container and by an editor', () => {
  const postCreate = join(REPO, '.devcontainer', 'post-create.sh');
  const hookEnv = () => {
    const base = env();
    delete base.PREQUEL_CONTAINER_LOCKED;
    return base;
  };

  it('post-create returns at once in a container it has already provisioned', () => {
    mkdirSync(state, { recursive: true });
    writeFileSync(join(state, 'created'), '');
    const res = spawnSync('bash', [postCreate], { encoding: 'utf8', env: hookEnv(), cwd: root });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('already provisioned');
  });

  it('post-create waits for a run that holds the lock', async () => {
    mkdirSync(state, { recursive: true });
    writeFileSync(join(state, 'created'), '');
    const held = join(root, 'held');
    const released = join(root, 'released');
    // The holder says when it has the lock and when it is about to let go, so
    // the case reads the order of events and no clock.
    const script = `exec flock "$1" bash -c 'touch "$1"; sleep 1; touch "$2"' _ "$2" "$3"`;
    const holder = spawn('bash', ['-c', script, '_', join(state, 'lock'), held, released], {
      stdio: 'ignore',
    });
    for (let i = 0; i < 200 && !existsSync(held); i++) {
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(existsSync(held)).toBe(true);
    const res = spawnSync('bash', [postCreate], { encoding: 'utf8', env: hookEnv(), cwd: root });
    const releasedFirst = existsSync(released);
    holder.kill();
    expect(res.status).toBe(0);
    expect(releasedFirst).toBe(true);
  });

  it.each(['post-create.sh', 'post-start.sh'])('%s takes the lock before anything else', (name) => {
    const text = readFileSync(join(REPO, '.devcontainer', name), 'utf8');
    const lock = text.indexOf('exec flock -o "$CONTAINER_STATE/lock"');
    expect(lock).toBeGreaterThan(-1);
    expect(lock).toBeLessThan(text.indexOf('cd "$(dirname "${BASH_SOURCE[0]}")/.."'));
  });
});
