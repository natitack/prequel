#!/usr/bin/env node
/**
 * The dev stack's front door: one port, routed by `Host`, shared by every slot. It belongs to
 * no stack: the first `dev-start.sh` starts it detached, and it exits once no lease is live.
 * Routes are read from config/product-topology.json at start, so a new product needs a restart.
 * Pointer: workers/README.md#the-front-door
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MAX_SLOTS, offsetForSlot, slotsDir } from '../lib/dev-ports.mjs';
import { FRONT_DOOR_PORT } from '../lib/ports.mjs';
import { PUBLIC_BASE_VAR, parsePublicBase, publicHostname } from '../lib/public-base.mjs';

/** Answered on any Host, so a probe needs no routed hostname. */
export const HEALTH_PATH = '/__front-door';

const SELF = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SELF), '..', '..');

/** Environment a detached door keeps. A stack's secrets are not on the list. */
const DAEMON_ENV = [
  'PATH',
  'HOME',
  'XDG_CACHE_HOME',
  'FRONT_DOOR_PORT',
  'FRONT_DOOR_TOPOLOGY',
  'FRONT_DOOR_IDLE_CHECK_MS',
  PUBLIC_BASE_VAR,
];

/**
 * Host → target for every slot, since the door outlives the stack that started it. A public
 * `base` also routes `<id><base>` to slot 0's SPA worker, where its tunnel delivers.
 */
export function deriveRoutes(topology, { base = null } = {}) {
  const publicBase = parsePublicBase(base ?? undefined);
  const routes = new Map();
  const add = (label, basePort, kind) => {
    if (!basePort) return;
    for (let slot = 0; slot < MAX_SLOTS; slot++) {
      const target = { port: basePort + offsetForSlot(slot), slot, kind };
      // Slot 0 has only the bare host: the gateway matches no `.s0.` label.
      const host = slot === 0 ? `${label}.localhost` : `${label}.s${slot}.localhost`;
      if (routes.has(host)) throw new Error(`two dev targets claim the host ${host}`);
      routes.set(host, target);
    }
  };
  const targets = (topology.spaWorkers ?? []).map((spa) => ({ id: spa.productId, ...spa }));
  for (const { id, devPort, vitePort } of targets) {
    add(id, devPort, 'worker');
    add(`${id}-vite`, vitePort, 'vite');
  }
  if (publicBase !== null) {
    for (const { productId, devPort } of topology.spaWorkers ?? []) {
      if (!devPort) continue;
      routes.set(publicHostname(productId, publicBase), {
        port: devPort,
        slot: 0,
        kind: 'worker',
        public: true,
      });
    }
  }
  return routes;
}

/** The hostname a `Host` header names: lowercased, no port, no trailing dot. */
export function hostOf(header) {
  return String(header ?? '')
    .toLowerCase()
    .replace(/:\d+$/, '')
    .replace(/\.$/, '');
}

/** `http://<host>` where the host ends there: not `<host>.evil.com`, not `<host>:8080`. */
const plainOrigin = (host) =>
  new RegExp(`http://${host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[/?#\\s,;"']|$)`, 'gi');

/**
 * Whether a request says it came over http on a public host. `wrangler dev` rewrites its URLs
 * to https, so auth trusts only the https origin, and the door refuses the other while it can.
 */
export function claimsPlainHttp(headers, host, route) {
  if (!route.public) return false;
  return ['origin', 'referer'].some((name) => plainOrigin(host).test(String(headers[name] ?? '')));
}

/**
 * Headers for a routed answer: a public-host URL is https, and `.localhost` routes pass through.
 */
export function publicAnswerHeaders(headers, host, route) {
  if (!route.public) return headers;
  const secure = (value) =>
    typeof value === 'string' ? value.replace(plainOrigin(host), `https://${host}`) : value;
  return Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [
      name,
      Array.isArray(value) ? value.map(secure) : secure(value),
    ])
  );
}

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(`${JSON.stringify(body)}\n`);
}

/** The proxy. `Host` passes through untouched: the gateway resolves the product from it. */
export function createFrontDoor({ routes }) {
  const server = http.createServer((req, res) => {
    if (req.url === HEALTH_PATH) {
      json(res, 200, { frontDoor: true, pid: process.pid, hosts: routes.size });
      return;
    }
    const host = hostOf(req.headers.host);
    const route = routes.get(host);
    if (!route) {
      json(res, 404, { error: 'unknown-host', host, hosts: [...routes.keys()] });
      return;
    }
    if (claimsPlainHttp(req.headers, host, route)) {
      json(res, 403, { error: 'insecure-origin', host });
      return;
    }
    const upstream = http.request(
      {
        host: 'localhost',
        port: route.port,
        method: req.method,
        path: req.url,
        headers: req.headers,
      },
      (answer) => {
        res.writeHead(answer.statusCode ?? 502, publicAnswerHeaders(answer.headers, host, route));
        answer.pipe(res);
      }
    );
    upstream.on('error', () => {
      if (res.headersSent) res.destroy();
      else json(res, 502, { error: 'upstream-unreachable', host, ...route });
    });
    req.pipe(upstream);
  });

  // Upgrades are replayed verbatim and then piped, so no frame is parsed here.
  server.on('upgrade', (req, socket, head) => {
    const route = routes.get(hostOf(req.headers.host));
    if (!route) {
      socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    const upstream = net.connect({ host: 'localhost', port: route.port }, () => {
      const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      }
      upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
      if (head?.length) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
    // Listens for `close`, not `end`: a closed browser tab would leave the other half open.
    upstream.on('error', () => socket.destroy());
    upstream.on('close', () => socket.destroy());
    socket.on('error', () => upstream.destroy());
    socket.on('close', () => upstream.destroy());
  });

  return server;
}

/** What holds a port: a front door (`running`), something else (`foreign`), or `down`. */
export function probe(port, timeoutMs = 1000) {
  return new Promise((resolve) => {
    const req = http.get(
      { host: 'localhost', port, path: HEALTH_PATH, timeout: timeoutMs, agent: false },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          try {
            const info = JSON.parse(body);
            if (info?.frontDoor === true) {
              resolve({ state: 'running', pid: info.pid, hosts: info.hosts });
              return;
            }
          } catch {
            // not ours
          }
          resolve({ state: 'foreign' });
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (err) => resolve({ state: err.code === 'ECONNREFUSED' ? 'down' : 'foreign' }));
  });
}

/** Whether a pid is alive, judged by signalling it; does not throw. */
function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

/** Slots whose dev-slot lease names a live pid: a stack that is up or starting. */
export function liveSlots({ dir = slotsDir(), isAlive = pidAlive } = {}) {
  const live = [];
  for (let slot = 0; slot < MAX_SLOTS; slot++) {
    try {
      const owner = JSON.parse(fs.readFileSync(path.join(dir, String(slot), 'owner.json'), 'utf8'));
      if (isAlive(owner?.pid)) live.push(slot);
    } catch {
      // no lease, or an unreadable one
    }
  }
  return live;
}

/** Whether anything accepts a connection on `port`. */
function listening(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: 'localhost', port });
    const done = (answer) => {
      socket.destroy();
      resolve(answer);
    };
    socket.setTimeout(500, () => done(false));
    socket.on('connect', () => done(true));
    socket.on('error', () => done(false));
  });
}

/** Whether a stack still needs the door: a live lease, or a listening target. */
async function stackIsUp(routes) {
  if (liveSlots().length > 0) return true;
  const ports = [...new Set([...routes.values()].map((r) => r.port))];
  return (await Promise.all(ports.map(listening))).some(Boolean);
}

export function daemonEnv(env) {
  return Object.fromEntries(DAEMON_ENV.filter((k) => env[k] !== undefined).map((k) => [k, env[k]]));
}

const portFromEnv = (env) => Number(env.FRONT_DOOR_PORT) || FRONT_DOOR_PORT;
const topologyPath = (env) =>
  env.FRONT_DOOR_TOPOLOGY || path.join(REPO_ROOT, 'config', 'product-topology.json');

function stateDir(env) {
  const cacheHome = env.XDG_CACHE_HOME || path.join(homedir(), '.cache');
  return path.join(cacheHome, 'prequel', 'front-door');
}

/** Run the door until no stack needs it for two checks in a row. */
function serve(env) {
  let routes;
  try {
    routes = deriveRoutes(JSON.parse(fs.readFileSync(topologyPath(env), 'utf8')), {
      base: env[PUBLIC_BASE_VAR],
    });
  } catch (err) {
    console.error(`front door: ${err.message}`);
    process.exit(2);
  }
  const server = createFrontDoor({ routes });
  const port = portFromEnv(env);
  server.on('error', (err) => {
    console.error(`front door: cannot listen on :${port} — ${err.message}`);
    process.exit(1);
  });
  server.listen(port, () => {
    console.log(`front door: listening on :${port}, ${routes.size} hosts`);
  });
  let idleChecks = 0;
  const timer = setInterval(
    async () => {
      idleChecks = (await stackIsUp(routes)) ? 0 : idleChecks + 1;
      if (idleChecks < 2) return;
      console.log('front door: no dev stack left, exiting');
      clearInterval(timer);
      server.close(() => process.exit(0));
      server.closeAllConnections();
    },
    Number(env.FRONT_DOOR_IDLE_CHECK_MS) || 30_000
  );
  process.on('SIGTERM', () => process.exit(0));
}

async function waitFor(port, state, attempts = 50) {
  for (let i = 0; i < attempts; i++) {
    const seen = await probe(port, 250);
    if (seen.state === state) return seen;
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

/** Start a detached door unless one is already listening. Exit status. */
async function ensure(env) {
  const port = portFromEnv(env);
  const seen = await probe(port);
  if (seen.state === 'running') {
    console.log(`front door: already running on :${port} (pid ${seen.pid})`);
    return 0;
  }
  if (seen.state === 'foreign') {
    console.error(`front door: :${port} is held by something that is not a front door`);
    return 1;
  }
  const dir = stateDir(env);
  fs.mkdirSync(dir, { recursive: true });
  const log = fs.openSync(path.join(dir, 'front-door.log'), 'a');
  // Its own session and a cwd outside every worktree: no stack's Ctrl+C reaches it.
  spawn(process.execPath, [SELF, 'serve'], {
    cwd: dir,
    env: daemonEnv(env),
    detached: true,
    stdio: ['ignore', log, log],
  }).unref();
  const up = await waitFor(port, 'running');
  if (!up) {
    console.error(
      `front door: did not come up on :${port} — see ${path.join(dir, 'front-door.log')}`
    );
    return 1;
  }
  console.log(`front door: started on :${port} (pid ${up.pid})`);
  return 0;
}

async function stop(env) {
  const port = portFromEnv(env);
  const seen = await probe(port);
  if (seen.state !== 'running') {
    console.log(`front door: not running on :${port}`);
    return 0;
  }
  process.kill(seen.pid, 'SIGTERM');
  if (!(await waitFor(port, 'down'))) {
    console.error(`front door: pid ${seen.pid} did not stop`);
    return 1;
  }
  console.log(`front door: stopped (pid ${seen.pid})`);
  return 0;
}

async function status(env, asJson) {
  const port = portFromEnv(env);
  const seen = await probe(port);
  if (asJson) console.log(JSON.stringify({ port, ...seen }));
  else console.log(`front door: ${seen.state} on :${port}${seen.pid ? ` (pid ${seen.pid})` : ''}`);
  return 0;
}

async function main(argv, env) {
  const [cmd = 'status'] = argv.filter((a) => !a.startsWith('-'));
  if (cmd === 'serve') return serve(env);
  if (cmd === 'port') {
    console.log(portFromEnv(env));
    return;
  }
  const commands = { ensure, stop, status: (e) => status(e, argv.includes('--json')) };
  if (!commands[cmd]) {
    console.error(`front-door: unknown command '${cmd}' (ensure | status | stop | port | serve)`);
    process.exit(2);
  }
  process.exit(await commands[cmd](env));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main(process.argv.slice(2), process.env);
}
