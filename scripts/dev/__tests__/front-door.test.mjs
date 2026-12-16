import { afterEach, describe, expect, it } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAX_SLOTS, SLOT_STRIDE } from '../../lib/dev-ports.mjs';
import {
  DESIGN_LAB_PORT,
  FRONT_DOOR_PORT,
  RESERVED_PORTS,
  reservedPortNumbers,
} from '../../lib/ports.mjs';
import {
  LOCAL_DEV_SLOTS,
  LOCAL_FRONT_DOOR_PORT,
  PRODUCT_IDS,
} from '../../../packages/product-manifest/src/index.ts';
import { RESERVED_PORTS as SCAFFOLD_RESERVED_PORTS } from '../../../packages/product-manifest/src/scaffold/index.ts';
import {
  claimsPlainHttp,
  HEALTH_PATH,
  createFrontDoor,
  daemonEnv,
  deriveRoutes,
  hostOf,
  liveSlots,
  probe,
  publicAnswerHeaders,
} from '../front-door.mjs';

/**
 * The front door: one port in front of every slot's dev stack, routing by Host.
 * Nothing here starts a dev stack or binds the real port — every listener is on
 * an ephemeral port, and the CLI runs against a temp cache dir.
 */

const REPO = join(process.cwd(), '..');
const SCRIPT = join(REPO, 'scripts', 'dev', 'front-door.mjs');
const TOPOLOGY = JSON.parse(readFileSync(join(REPO, 'config', 'product-topology.json'), 'utf8'));

const cleanups = [];
afterEach(async () => {
  for (const fn of cleanups.splice(0).reverse()) await fn();
});

/** Listen on an ephemeral port; closed again after the test. */
function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, () => {
      cleanups.push(
        () =>
          new Promise((done) => {
            server.close(done);
            server.closeAllConnections?.();
          })
      );
      resolve(server.address().port);
    });
  });
}

/** A port nothing listens on: bound once, then released. */
async function closedPort() {
  const s = net.createServer();
  const port = await new Promise((resolve) => s.listen(0, () => resolve(s.address().port)));
  await new Promise((done) => s.close(done));
  return port;
}

/** One request to 127.0.0.1:<port> with an explicit Host header. */
function get(port, host, path = '/', headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path, headers: { host, ...headers }, agent: false },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (body += c));
        res.on('end', () =>
          resolve({ status: res.statusCode, body, location: res.headers.location })
        );
      }
    );
    req.on('error', reject);
    req.end();
  });
}

/** An upstream that reports what it was asked, so a test can see what arrived. */
async function echoUpstream() {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ url: req.url, host: req.headers.host }));
  });
  // After the 101 the connection is a byte pipe; echoing is all a test needs.
  server.on('upgrade', (req, socket) => {
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: echo\r\nConnection: Upgrade\r\nX-Seen-Url: ${req.url}\r\n\r\n`
    );
    socket.on('data', (chunk) => socket.write(chunk));
    socket.on('error', () => {});
    cleanups.push(() => socket.destroy());
  });
  return listen(server);
}

async function doorFor(routes) {
  return listen(createFrontDoor({ routes }));
}

describe('the reserved port', () => {
  it('is allocated like every other dev port, and bound by no single stack', () => {
    expect(RESERVED_PORTS).toContainEqual(
      expect.objectContaining({ port: FRONT_DOOR_PORT, boundBy: 'external', slotShifted: false })
    );
  });

  it('is in the committed topology, where topology:check and C23 see it', () => {
    expect(TOPOLOGY.ports.reserved.map((r) => r.port)).toContain(FRONT_DOOR_PORT);
  });

  it('is the one number the manifest, the scaffold and the design lab use', () => {
    expect(LOCAL_FRONT_DOOR_PORT).toBe(FRONT_DOOR_PORT);
    expect([...SCAFFOLD_RESERVED_PORTS].sort()).toEqual(reservedPortNumbers().sort());
    const labConfig = readFileSync(join(REPO, 'lab/ui/vite.config.ts'), 'utf8');
    expect(labConfig).toMatch(new RegExp(`\\bport: ${DESIGN_LAB_PORT},`));
  });

  it('sits below every slot-shifted port, so no slot can collide with it', () => {
    const lowest = Math.min(...TOPOLOGY.ports.workers, ...TOPOLOGY.ports.vite);
    expect(FRONT_DOOR_PORT).toBeLessThan(lowest);
  });
});

describe('deriveRoutes', () => {
  const routes = deriveRoutes(TOPOLOGY);

  it('covers every SPA worker and every Vite port the topology lists', () => {
    for (const spa of TOPOLOGY.spaWorkers) {
      expect(routes.get(`${spa.productId}.localhost`)).toMatchObject({ port: spa.devPort });
      expect(routes.get(`${spa.productId}-vite.localhost`)).toMatchObject({ port: spa.vitePort });
    }
    const routed = new Set([...routes.values()].filter((r) => r.slot === 0).map((r) => r.port));
    for (const port of TOPOLOGY.ports.vite) expect(routed).toContain(port);
    for (const spa of TOPOLOGY.spaWorkers) expect(routed).toContain(spa.devPort);
  });

  it('holds every slot in one table, whichever stack starts the door', () => {
    const host = (label, slot) =>
      slot === 0 ? `${label}.localhost` : `${label}.s${slot}.localhost`;
    for (const spa of TOPOLOGY.spaWorkers) {
      for (let slot = 0; slot < MAX_SLOTS; slot++) {
        expect(routes.get(host(spa.productId, slot))).toEqual(
          expect.objectContaining({ port: spa.devPort + slot * SLOT_STRIDE, slot })
        );
        expect(routes.get(host(`${spa.productId}-vite`, slot))).toEqual(
          expect.objectContaining({ port: spa.vitePort + slot * SLOT_STRIDE, slot })
        );
      }
    }
    expect(routes.has(`${TOPOLOGY.spaWorkers[0].productId}.s${MAX_SLOTS}.localhost`)).toBe(false);
  });

  it("routes as many slots as product-manifest's LOCAL_DEV_SLOTS", () => {
    expect(MAX_SLOTS).toBe(LOCAL_DEV_SLOTS);
  });

  it('gives slot 0 one name, the unqualified host: the gateway matches no .s0. label', () => {
    for (const spa of TOPOLOGY.spaWorkers) {
      expect(routes.get(`${spa.productId}.localhost`)).toMatchObject({ slot: 0 });
      expect(routes.has(`${spa.productId}.s0.localhost`)).toBe(false);
    }
  });

  it("names every product as the manifest's own local apex does", () => {
    for (const spa of TOPOLOGY.spaWorkers) {
      expect(routes.has(`${spa.productId}.localhost`)).toBe(true);
    }
  });

  it('refuses two targets that would share a hostname', () => {
    const clash = {
      spaWorkers: [
        { productId: 'a', devPort: 1, vitePort: 2 },
        { productId: 'a-vite', devPort: 3, vitePort: 4 },
      ],
    };
    expect(() => deriveRoutes(clash)).toThrow(/a-vite/);
  });

  it('is empty for a topology with no products', () => {
    expect(deriveRoutes({}).size).toBe(0);
  });
});

describe('deriveRoutes with a public base', () => {
  const BASE = '--pr-12.example.dev';
  const plain = deriveRoutes(TOPOLOGY);
  const routes = deriveRoutes(TOPOLOGY, { base: BASE });

  it("routes <id><base> to slot 0's SPA worker, for every product in the manifest", () => {
    expect(PRODUCT_IDS.length).toBeGreaterThan(0);
    for (const id of PRODUCT_IDS) {
      const spa = TOPOLOGY.spaWorkers.find((entry) => entry.productId === id);
      expect(routes.get(`${id}${BASE}`)).toEqual({
        port: spa.devPort,
        slot: 0,
        kind: 'worker',
        public: true,
      });
      expect(routes.get(`${id}${BASE}`).port).toBe(routes.get(`${id}.localhost`).port);
    }
  });

  it('adds those hosts and no other: no Vite server, no wildcard', () => {
    const added = [...routes.keys()].filter((host) => !plain.has(host));
    expect(added.sort()).toEqual(PRODUCT_IDS.map((id) => `${id}${BASE}`).sort());
    for (const [host, target] of plain) expect(routes.get(host)).toEqual(target);
    expect(added.join()).not.toContain('*');
  });

  it('is the plain table with no base', () => {
    for (const base of [undefined, null, '']) {
      expect([...deriveRoutes(TOPOLOGY, { base })]).toEqual([...plain]);
    }
    expect([...plain.keys()].every((host) => host.endsWith('.localhost'))).toBe(true);
  });

  it.each(['.example.dev', 'example.dev', '--pr-12.example.dev:443', '--pr-12.*.dev'])(
    'refuses the base %j',
    (base) => {
      expect(() => deriveRoutes(TOPOLOGY, { base })).toThrow(/STACK_PUBLIC_BASE/);
    }
  );

  it('proxies a public host with its Host header kept, and no other public host', async () => {
    const upstream = await echoUpstream();
    const table = deriveRoutes(
      { spaWorkers: [{ productId: 'notes', devPort: upstream, vitePort: 1 }] },
      { base: BASE }
    );
    const door = await doorFor(table);

    // As cloudflared delivers it: the public name, no port.
    const res = await get(door, 'notes--pr-12.example.dev', '/api/auth/config');
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({
      url: '/api/auth/config',
      host: 'notes--pr-12.example.dev',
    });

    for (const host of [
      'notes--pr-13.example.dev',
      'example.dev',
      'notes.example.dev',
      'notes--pr-12.example.dev.evil.com',
      'notes-vite--pr-12.example.dev',
    ]) {
      expect((await get(door, host)).status).toBe(404);
    }
  });
});

describe('a public host is https, on both sides of the door', () => {
  const HOST = 'notes--pr-12.example.dev';
  const route = { port: 1, slot: 0, kind: 'worker', public: true };
  const local = { port: 1, slot: 0, kind: 'worker' };

  it.each([
    [`http://${HOST}/`, `https://${HOST}/`],
    [`http://${HOST}/app?x=1#y`, `https://${HOST}/app?x=1#y`],
    [`http://${HOST}`, `https://${HOST}`],
  ])('moves the Location %s to https', (location, expected) => {
    expect(publicAnswerHeaders({ location, 'x-other': '1' }, HOST, route)).toEqual({
      location: expected,
      'x-other': '1',
    });
  });

  it.each([
    '/relative',
    `https://${HOST}/`,
    `http://${HOST}.evil.com/`,
    `http://${HOST}:8080/`,
    'http://notes--pr-13.example.dev/',
    'http://accounts.example/o/oauth2',
  ])('leaves the Location %s as it is', (location) => {
    expect(publicAnswerHeaders({ location }, HOST, route)).toEqual({ location });
  });

  it('moves every header that names the host, cookies included, and touches nothing else', () => {
    expect(
      publicAnswerHeaders(
        {
          'access-control-allow-origin': `http://${HOST}`,
          'set-cookie': ['a=1; Path=/', `b=http://${HOST}/x`],
          'content-length': '12',
        },
        HOST,
        route
      )
    ).toEqual({
      'access-control-allow-origin': `https://${HOST}`,
      'set-cookie': ['a=1; Path=/', `b=https://${HOST}/x`],
      'content-length': '12',
    });
  });

  it('touches no answer on a .localhost route', () => {
    const headers = { location: 'http://notes.localhost/' };
    expect(publicAnswerHeaders(headers, 'notes.localhost', local)).toBe(headers);
  });

  it.each([
    [{ origin: `http://${HOST}` }, true],
    [{ referer: `http://${HOST}/sign-in` }, true],
    [{ origin: `HTTP://${HOST}` }, true],
    [{ origin: `https://${HOST}` }, false],
    [{ origin: `https://${HOST}`, referer: `https://${HOST}/sign-in` }, false],
    [{ origin: `http://${HOST}.evil.com` }, false],
    [{ origin: `http://${HOST}:8080` }, false],
    [{}, false],
  ])('claimsPlainHttp(%j) is %s', (headers, expected) => {
    expect(claimsPlainHttp(headers, HOST, route)).toBe(expected);
  });

  it('never refuses a .localhost request, whose origin is http', () => {
    const host = 'notes.localhost';
    expect(claimsPlainHttp({ origin: `http://${host}` }, host, local)).toBe(false);
  });

  it('is applied by the proxy: an http origin is refused, a redirect leaves on https', async () => {
    let reached = 0;
    const upstream = await listen(
      http.createServer((req, res) => {
        reached++;
        res.writeHead(302, { location: `http://${req.headers.host}/done` });
        res.end();
      })
    );
    const door = await doorFor(
      deriveRoutes(
        { spaWorkers: [{ productId: 'notes', devPort: upstream, vitePort: 1 }] },
        { base: '--pr-12.example.dev' }
      )
    );
    expect((await get(door, HOST)).location).toBe(`https://${HOST}/done`);
    expect(reached).toBe(1);

    const refused = await get(door, HOST, '/api/auth/sign-in/magic-link', {
      origin: `http://${HOST}`,
    });
    expect(refused.status).toBe(403);
    expect(JSON.parse(refused.body)).toEqual({ error: 'insecure-origin', host: HOST });
    expect(reached).toBe(1);

    expect((await get(door, HOST, '/', { origin: `https://${HOST}` })).status).toBe(302);
    // The local name is http by design, and is not a public route.
    expect(
      (
        await get(door, `notes.localhost:${door}`, '/', {
          origin: 'http://notes.localhost',
        })
      ).status
    ).toBe(302);
  });
});

describe('hostOf', () => {
  it.each([
    [`notes.localhost:${FRONT_DOOR_PORT}`, 'notes.localhost'],
    ['Notes.S1.localhost', 'notes.s1.localhost'],
    ['notes.localhost.', 'notes.localhost'],
    [undefined, ''],
  ])('%s → %s', (header, host) => {
    expect(hostOf(header)).toBe(host);
  });
});

describe('the proxy', () => {
  it('routes by Host, keeps the Host header and passes the query string through', async () => {
    const upstream = await echoUpstream();
    const door = await doorFor(new Map([['app.localhost', { port: upstream, slot: 0 }]]));

    const res = await get(door, `app.localhost:${door}`, '/path?a=1&b=2');

    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ url: '/path?a=1&b=2', host: `app.localhost:${door}` });
  });

  it('sends each slot-qualified host to its own upstream', async () => {
    const [slot0, slot1] = [await echoUpstream(), await echoUpstream()];
    const hits = [];
    const door = await doorFor(
      new Map([
        ['app.localhost', { port: slot0, slot: 0 }],
        ['app.s1.localhost', { port: slot1, slot: 1 }],
      ])
    );
    for (const host of ['app.localhost', 'app.s1.localhost']) {
      hits.push(JSON.parse((await get(door, host, `/${host}`)).body).url);
    }
    expect(hits).toEqual(['/app.localhost', '/app.s1.localhost']);
  });

  it('routes nothing on the bare localhost host', async () => {
    const door = await doorFor(new Map());
    const res = await get(door, `localhost:${door}`, '/api/notes');
    expect(res.status).toBe(404);
    expect(JSON.parse(res.body).error).toBe('unknown-host');
  });

  it('answers 404 for a host it does not route, and names the ones it does', async () => {
    const door = await doorFor(new Map([['app.localhost', { port: 1, slot: 0 }]]));

    const res = await get(door, 'nope.localhost');

    expect(res.status).toBe(404);
    expect(JSON.parse(res.body)).toEqual({
      error: 'unknown-host',
      host: 'nope.localhost',
      hosts: ['app.localhost'],
    });
  });

  it('answers 502 when the routed target is not listening', async () => {
    const port = await closedPort();
    const door = await doorFor(new Map([['app.localhost', { port, slot: 2 }]]));

    const res = await get(door, 'app.localhost');

    expect(res.status).toBe(502);
    expect(JSON.parse(res.body)).toMatchObject({ error: 'upstream-unreachable', port, slot: 2 });
  });

  it('passes a WebSocket upgrade through, query string included', async () => {
    const upstream = await echoUpstream();
    const door = await doorFor(new Map([['app-vite.localhost', { port: upstream, slot: 0 }]]));

    const echoed = await new Promise((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1',
        port: door,
        path: '/?token=abc',
        headers: { host: 'app-vite.localhost', connection: 'Upgrade', upgrade: 'echo' },
      });
      req.on('upgrade', (res, socket) => {
        socket.once('data', (chunk) => {
          socket.destroy();
          resolve({ status: res.statusCode, seen: res.headers['x-seen-url'], data: String(chunk) });
        });
        socket.write('ping');
      });
      req.on('error', reject);
      req.end();
    });

    expect(echoed).toEqual({ status: 101, seen: '/?token=abc', data: 'ping' });
  });

  it('closes an upgrade for a host it does not route', async () => {
    const door = await doorFor(new Map());
    const status = await new Promise((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1',
        port: door,
        headers: { host: 'nope.localhost', connection: 'Upgrade', upgrade: 'echo' },
      });
      req.on('response', (res) => resolve(res.statusCode));
      req.on('error', reject);
      req.end();
    });
    expect(status).toBe(404);
  });
});

describe('probe', () => {
  it('recognises a running front door by its health answer', async () => {
    const door = await doorFor(new Map([['app.localhost', { port: 1, slot: 0 }]]));
    expect(await probe(door)).toMatchObject({ state: 'running', pid: process.pid, hosts: 1 });
    expect((await get(door, 'anything', HEALTH_PATH)).status).toBe(200);
  });

  it('calls a port something else holds foreign, and a free one down', async () => {
    const other = await listen(http.createServer((_req, res) => res.end('not a front door')));
    expect(await probe(other)).toEqual({ state: 'foreign' });
    expect(await probe(await closedPort())).toEqual({ state: 'down' });
  });
});

describe('liveSlots', () => {
  it('counts a lease whose pid is alive, and no other', () => {
    const dir = mkdtempSync(join(tmpdir(), 'front-door-leases-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
    const lease = (slot, owner) => {
      mkdirSync(join(dir, String(slot)), { recursive: true });
      writeFileSync(join(dir, String(slot), 'owner.json'), owner);
    };
    lease(0, JSON.stringify({ slot: 0, pid: process.pid }));
    lease(1, JSON.stringify({ slot: 1, pid: 2 ** 22 + 1 }));
    lease(2, 'not json');

    expect(liveSlots({ dir })).toEqual([0]);
    expect(liveSlots({ dir: join(dir, 'missing') })).toEqual([]);
  });
});

/**
 * A cache dir with no lease, and a topology of one product on two ports that
 * were closed a moment ago. The door routes each port in every slot, so it
 * probes `MAX_SLOTS` ports per target and only slot 0's were ever checked:
 * anything else on the machine can hold the rest. `routed: false` is a topology
 * with no target, for a test whose door must see no stack at all.
 */
async function isolated({ routed = true } = {}) {
  const cache = mkdtempSync(join(tmpdir(), 'front-door-cache-'));
  cleanups.push(() => rmSync(cache, { recursive: true, force: true }));
  const topology = join(cache, 'topology.json');
  const spaWorkers = routed
    ? [{ productId: 'app', devPort: await closedPort(), vitePort: await closedPort() }]
    : [];
  writeFileSync(topology, JSON.stringify({ spaWorkers }));
  const port = await closedPort();
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    XDG_CACHE_HOME: cache,
    FRONT_DOOR_PORT: String(port),
    FRONT_DOOR_TOPOLOGY: topology,
  };
  return { cache, port, env, spaWorkers };
}

/** `serve` in the foreground, its output kept for a failure to quote. */
function serveDoor(env) {
  const child = spawn(process.execPath, [SCRIPT, 'serve'], {
    env: { ...env, FRONT_DOOR_IDLE_CHECK_MS: '50' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const door = { child, output: '' };
  cleanups.push(() => {
    child.kill();
    return door.exited;
  });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk) => (door.output += chunk));
  }
  door.exited = new Promise((resolve) =>
    child.on('exit', (code, signal) => resolve(code ?? signal))
  );
  // `exitStatus` appears once it has exited, so `awaitListening` can tell a door
  // that is still starting from one that is already gone.
  door.exited.then((status) => (door.exitStatus = status));
  return door;
}

/** The door's exit status, or `still running` once `ms` have passed. */
function exitWithin(door, ms) {
  let timer;
  const late = new Promise((resolve) => (timer = setTimeout(resolve, ms, 'still running')));
  return Promise.race([door.exited, late]).finally(() => clearTimeout(timer));
}

/**
 * Waits until the door answers. A spawn plus `server.listen` is not instant, and `probe` reports
 * the ECONNREFUSED of a door that has not bound yet as `down`, the same word as an exited one.
 * A fixed sleep before one probe would time the machine, not the door, so poll instead.
 * Pass `door` to fail at once, with its output, when it exited.
 */
async function awaitListening(port, door, attempts = 50) {
  for (let i = 0; i < attempts; i++) {
    if ((await probe(port)).state === 'running') return;
    if (door && 'exitStatus' in door) {
      throw new Error(`the door exited with ${door.exitStatus} before it listened\n${door.output}`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(
    `the door never listened on :${port}, in ${(attempts * 100) / 1000} s${door ? `\n${door.output}` : ''}`
  );
}

/** A listener on `base + SLOT_STRIDE`, on a `base` nothing listens on. */
async function slotOneListener() {
  for (;;) {
    const base = await closedPort();
    const server = net.createServer();
    const bound = await new Promise((resolve) => {
      server.once('error', () => resolve(false));
      server.listen(base + SLOT_STRIDE, () => resolve(true));
    });
    if (!bound) continue;
    cleanups.push(() => new Promise((done) => server.close(done)));
    return base;
  }
}

const cli = (env, ...args) =>
  spawnSync(process.execPath, [SCRIPT, ...args], { env, encoding: 'utf8', timeout: 20_000 });

describe('the CLI', () => {
  it('starts one door, reuses it from a second stack, and stops it', async () => {
    const { cache, port, env } = await isolated();
    // A live lease, as dev-start.sh holds while its stack runs.
    mkdirSync(join(cache, 'prequel', 'dev-slots', '1'), { recursive: true });
    writeFileSync(
      join(cache, 'prequel', 'dev-slots', '1', 'owner.json'),
      JSON.stringify({ slot: 1, pid: process.pid })
    );
    cleanups.push(() => cli(env, 'stop'));

    const first = cli(env, 'ensure');
    const started = await probe(port);
    const second = cli(env, 'ensure');
    const reused = await probe(port);

    expect(first.status).toBe(0);
    expect(first.stdout).toMatch(/started/);
    expect(started.state).toBe('running');
    expect(second.status).toBe(0);
    expect(second.stdout).toMatch(/already running/);
    expect(reused.pid).toBe(started.pid);
    expect(JSON.parse(cli(env, 'status', '--json').stdout)).toMatchObject({
      port,
      state: 'running',
      pid: started.pid,
    });
    expect(cli(env, 'port').stdout.trim()).toBe(String(port));

    expect(cli(env, 'stop').status).toBe(0);
    expect(await probe(port)).toEqual({ state: 'down' });
  });

  it('does not hand the door the environment it was started from', () => {
    expect(
      daemonEnv({ PATH: '/bin', FRONT_DOOR_PORT: '1', BETTER_AUTH_SECRET: 'not-for-a-daemon' })
    ).toEqual({ PATH: '/bin', FRONT_DOOR_PORT: '1' });
  });

  it('hands a detached door the public base, which is no secret', () => {
    expect(daemonEnv({ PATH: '/bin', STACK_PUBLIC_BASE: '--pr-12.example.dev' })).toEqual({
      PATH: '/bin',
      STACK_PUBLIC_BASE: '--pr-12.example.dev',
    });
  });

  it('serves the public hosts when started with a base, and refuses a bad one', async () => {
    const { env, port } = await isolated();
    const door = spawn(process.execPath, [SCRIPT, 'serve'], {
      env: { ...env, STACK_PUBLIC_BASE: '--pr-12.example.dev' },
      stdio: 'ignore',
    });
    const exited = new Promise((done) => door.on('exit', done));
    cleanups.push(() => {
      door.kill('SIGTERM');
      return exited;
    });
    await awaitListening(port);
    const unknown = JSON.parse((await get(port, 'nothing.example')).body);
    expect(unknown.hosts).toContain('app--pr-12.example.dev');

    const bad = cli({ ...env, STACK_PUBLIC_BASE: '.example.dev' }, 'serve');
    expect(bad.status).toBe(2);
    expect(bad.stderr).toMatch(/STACK_PUBLIC_BASE/);
  });

  it('refuses to start over a port something else holds', async () => {
    const { env } = await isolated();
    const other = await listen(http.createServer((_req, res) => res.end('mine')));

    const result = cli({ ...env, FRONT_DOOR_PORT: String(other) }, 'ensure');

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/not a front door/);
  });

  it('exits by itself once no stack is left, and not before', async () => {
    // No routed target: the lease is the only thing this door can read as a stack.
    const { cache, port, env } = await isolated({ routed: false });
    const lease = join(cache, 'prequel', 'dev-slots', '0');
    mkdirSync(lease, { recursive: true });
    writeFileSync(join(lease, 'owner.json'), JSON.stringify({ slot: 0, pid: process.pid }));
    const door = serveDoor(env);
    await awaitListening(port, door);

    // Several idle checks pass while the lease is live, and the door stays up.
    // At 50 ms a check and two to exit, 600 ms is about a dozen of them, and the
    // door has to survive every one: `exitWithin` is what proves "not before".
    expect(await exitWithin(door, 600), door.output).toBe('still running');
    expect((await probe(port)).state, door.output).toBe('running');

    rmSync(lease, { recursive: true, force: true });
    const exit = await exitWithin(door, 10_000);
    const saw = {
      exit,
      leaseStillThere: existsSync(lease),
      probe: await probe(port),
      output: door.output,
    };
    expect(saw, JSON.stringify(saw, null, 2)).toMatchObject({ exit: 0, probe: { state: 'down' } });
  });

  it('stays up, with no lease, while another slot has a listening target', async () => {
    const { cache, port, env } = await isolated({ routed: false });
    const topology = { spaWorkers: [{ productId: 'app', devPort: await slotOneListener() }] };
    writeFileSync(join(cache, 'topology.json'), JSON.stringify(topology));
    const door = serveDoor(env);
    await awaitListening(port, door);

    const exit = await exitWithin(door, 1_000);

    expect(exit, door.output).toBe('still running');
    expect((await probe(port)).state, door.output).toBe('running');
  });
});

describe('stack-check.sh', () => {
  // Spawned, not spawnSync: the door under test lives in this process, and a
  // blocked event loop could not answer the script's probe.
  const stackCheck = (env) =>
    new Promise((resolve) => {
      const child = spawn('bash', [join(REPO, 'scripts', 'dev', 'stack-check.sh'), '--json'], {
        cwd: REPO,
        env: { ...process.env, ...env },
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      let out = '';
      child.stdout.on('data', (chunk) => (out += chunk));
      child.on('close', () => resolve(JSON.parse(out)));
    });

  it('reports the front door from any slot, running or not', async () => {
    const door = await doorFor(new Map([['app.localhost', { port: 1, slot: 0 }]]));
    const down = await closedPort();

    const fromSlot1 = await stackCheck({ FRONT_DOOR_PORT: String(door), DEV_PORT_OFFSET: '1000' });
    const withNoDoor = await stackCheck({ FRONT_DOOR_PORT: String(down), DEV_PORT_OFFSET: '0' });

    expect(fromSlot1.frontDoor).toEqual({ port: door, state: 'running' });
    expect(withNoDoor.frontDoor).toEqual({ port: down, state: 'down' });
  });
});

describe('the devcontainer', () => {
  const read = (file) => readFileSync(join(REPO, '.devcontainer', file), 'utf8');

  // An editor's devcontainer forward binds every interface; a compose `ports:` entry does not.
  it('publishes the front door, the design lab and the login callback on the host loopback, from compose alone', () => {
    const published = [...read('docker-compose.yml').matchAll(/^\s+- '([\d.]+:\d+:\d+)'/gm)];
    expect(published.map((m) => m[1])).toEqual(
      expect.arrayContaining([
        `127.0.0.1:${FRONT_DOOR_PORT}:${FRONT_DOOR_PORT}`,
        `127.0.0.1:${DESIGN_LAB_PORT}:${DESIGN_LAB_PORT}`,
      ])
    );
    const callback = /^CALLBACK_PORT=(\d+)$/m.exec(
      readFileSync(join(REPO, 'scripts/dev/cf-login.sh'), 'utf8')
    )?.[1];
    expect(published.map((m) => m[1])).toContain(`127.0.0.1:${callback}:${callback}`);
    // An editor key beside it is a second publish, in a form an editor rewrites.
    expect(read('devcontainer.json')).not.toMatch(/^\s*"(forwardPorts|appPort)":/m);
  });
});
