#!/usr/bin/env node
/**
 * Dev-slot leases: which worktree owns which set of dev ports. A slot is an integer
 * 0..MAX_SLOTS-1 that shifts every dev port by SLOT_STRIDE * slot (scripts/lib/dev-ports.mjs).
 * It is an allocator, not a mutex, and self-healing: a lease whose pid is dead or whose worktree
 * is gone is reclaimed on sight. A hash of the worktree name would collide, so slots are allocated.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { MAX_SLOTS, offsetForSlot, registryPathFor, slotsDir } from '../lib/dev-ports.mjs';

const argv = process.argv.slice(2);
const cmd = argv.find((a) => !a.startsWith('-')) ?? 'current';
const flag = (name) => argv.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('-') ? argv[i + 1] : fallback;
};

const git = (...args) => {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
};

const REPO = git('rev-parse', '--show-toplevel') || process.cwd();
const BRANCH = git('rev-parse', '--abbrev-ref', 'HEAD') || '?';
const DIR = slotsDir();

/** Whether a pid is alive, judged by signalling it; does not throw. */
const alive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};

const ownerPath = (slot) => path.join(DIR, String(slot), 'owner.json');

function readOwner(slot) {
  try {
    const o = JSON.parse(fs.readFileSync(ownerPath(slot), 'utf8'));
    return typeof o === 'object' && o ? o : null;
  } catch {
    return null;
  }
}

/** Ports listening, as a Set; empty on failure. Anything bound there means a stack runs. */
function listeningPorts() {
  try {
    const out = execFileSync('ss', ['-tlnH'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const ports = new Set();
    for (const line of out.split('\n')) {
      const addr = line.trim().split(/\s+/)[3];
      if (!addr) continue;
      const p = Number(addr.slice(addr.lastIndexOf(':') + 1));
      if (Number.isInteger(p)) ports.add(p);
    }
    return ports;
  } catch {
    return new Set();
  }
}

/** Base dev ports from the generated topology; [] if unreadable. */
function basePorts() {
  try {
    const t = JSON.parse(fs.readFileSync(path.join(REPO, 'config/product-topology.json'), 'utf8'));
    return [...(t.ports?.workers ?? []), ...(t.ports?.vite ?? [])];
  } catch {
    return [];
  }
}

let _listening = null;
const listening = () => (_listening ??= listeningPorts());

/**
 * Why a lease is no longer valid, or null. A slot is live if its recorded pid is alive (covers
 * startup, before a port binds) or any of its ports listens (the durable signal once up).
 * The pid is the caller's long-lived `--pid`, not `process.ppid`, a short-lived subshell.
 * A wrongly stolen slot breaks a running stack, so the check leans towards holding it.
 */
function staleReason(o) {
  if (!o) return 'unreadable';
  if (!fs.existsSync(o.worktree)) return 'worktree no longer exists';
  if (alive(o.pid)) return null;
  const ports = listening();
  const held = basePorts().filter((b) => ports.has(b + (o.offset ?? 0)));
  if (held.length > 0) return null;
  return `pid ${o.pid} is gone and no port in slot ${o.slot} is listening`;
}

function survey() {
  const rows = [];
  for (let slot = 0; slot < MAX_SLOTS; slot++) {
    const o = readOwner(slot);
    rows.push({
      slot,
      offset: offsetForSlot(slot),
      owner: o,
      stale: o ? staleReason(o) : null,
      free: !o || Boolean(staleReason(o)),
    });
  }
  return rows;
}

function release(slot) {
  try {
    fs.rmSync(path.join(DIR, String(slot)), { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

function label(o) {
  return o ? `${path.basename(o.worktree)} (${o.branch})` : '—';
}

function uptime(o) {
  if (!o?.startedAt) return '';
  const s = Math.max(
    0,
    Math.round((Number(process.env.DEV_SLOT_NOW || Date.now()) - o.startedAt) / 1000)
  );
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  return `${Math.floor(s / 3600)}h${Math.floor((s % 3600) / 60)}m`;
}

function printTable(rows) {
  for (const r of rows) {
    const state =
      r.owner && !r.stale
        ? label(r.owner)
        : r.stale
          ? `${label(r.owner)} — STALE: ${r.stale}`
          : 'free';
    const up = r.owner && !r.stale ? uptime(r.owner) : '';
    console.log(`  slot ${r.slot}  +${String(r.offset).padEnd(5)} ${state.padEnd(52)} ${up}`);
  }
}

switch (cmd) {
  case 'registry-path':
    console.log(registryPathFor(REPO));
    break;

  case 'list': {
    const rows = survey();
    if (flag('json')) console.log(JSON.stringify(rows, null, 2));
    else printTable(rows);
    break;
  }

  case 'current': {
    const rows = survey();
    const mine = rows.find((r) => r.owner && !r.stale && r.owner.worktree === REPO);
    if (flag('json')) {
      console.log(JSON.stringify(mine ?? null));
    } else if (mine) {
      console.log(`slot ${mine.slot} (offset +${mine.offset}) — ${label(mine.owner)}`);
    } else {
      console.log('no slot held by this worktree');
    }
    process.exitCode = mine ? 0 : 1;
    break;
  }

  case 'reap': {
    let n = 0;
    for (const r of survey()) {
      if (r.owner && r.stale) {
        console.log(`  reclaimed slot ${r.slot} from ${label(r.owner)} — ${r.stale}`);
        release(r.slot);
        n++;
      }
    }
    console.log(n === 0 ? 'nothing to reap' : `reaped ${n} slot(s)`);
    break;
  }

  case 'release': {
    const mine = survey().find((r) => r.owner?.worktree === REPO);
    if (mine) {
      release(mine.slot);
      if (!flag('quiet')) console.log(`released slot ${mine.slot}`);
    }
    break;
  }

  case 'acquire': {
    const want = process.env.DEV_SLOT ? Number(process.env.DEV_SLOT) : null;
    const owner = acquire(want);

    if (flag('shell')) {
      console.log(`export DEV_SLOT=${owner.slot}`);
      console.log(`export DEV_PORT_OFFSET=${owner.offset}`);
      console.log(`export WRANGLER_REGISTRY_PATH=${JSON.stringify(registryPathFor(REPO))}`);
    } else if (flag('json')) {
      console.log(JSON.stringify(owner, null, 2));
    } else {
      console.log(`slot ${owner.slot} (offset +${owner.offset}, ports base+${owner.offset})`);
    }
    break;
  }

  default:
    console.error(`dev-slot: unknown command '${cmd}'`);
    console.error(
      '  acquire [--pid <pid>] [--shell|--json] | release | current | list | reap | registry-path'
    );
    process.exit(2);
}

/**
 * Take a slot, re-surveying on a lost `mkdir` race. The race is benign: the winner is another
 * worktree or this one, and either way the loser picks again.
 */
function acquire(want, attempt = 0) {
  const MAX_ATTEMPTS = 6;
  let rows = survey();

  // Reclaim first, so a crashed stack never holds a slot and `acquire` needs no `reap`.
  for (const r of rows) if (r.owner && r.stale) release(r.slot);
  rows = survey();

  // Sticky: a restart reuses the slot, since bookmarks and forwarded ports tie to its port.
  let chosen = rows.find((r) => r.owner && !r.stale && r.owner.worktree === REPO)?.slot ?? null;

  if (chosen === null && want !== null) {
    const r = rows[want];
    if (!r) {
      console.error(`dev-slot: DEV_SLOT must be 0..${MAX_SLOTS - 1} (got ${want})`);
      process.exit(2);
    }
    if (!r.free) {
      console.error(`dev-slot: slot ${want} is held by ${label(r.owner)}`);
      process.exit(1);
    }
    chosen = want;
  }

  if (chosen === null) chosen = rows.find((r) => r.free)?.slot ?? null;

  if (chosen === null) {
    console.error('');
    console.error(`✗ No dev slot free (${MAX_SLOTS}/${MAX_SLOTS} in use).`);
    console.error('');
    for (const r of rows) {
      console.error(
        `    slot ${r.slot}  ${label(r.owner).padEnd(48)} pid ${String(r.owner?.pid ?? '?').padEnd(7)} up ${uptime(r.owner)}`
      );
    }
    console.error('');
    console.error('  Release one:            cd <that worktree> && pnpm run dev:kill');
    console.error('  Reclaim dead leases:    node scripts/dev/dev-slot.mjs reap');
    console.error('');
    process.exit(1);
  }

  // The parent is created first: mkdir without `recursive` raises ENOENT on a fresh cache.
  fs.mkdirSync(DIR, { recursive: true });

  // mkdir is the atomic claim; the directory is taken before `owner.json` is written.
  const dir = path.join(DIR, String(chosen));
  const held = readOwner(chosen);
  const alreadyOurs = held && held.worktree === REPO;
  if (!alreadyOurs) {
    try {
      fs.mkdirSync(dir, { recursive: false });
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const now = readOwner(chosen);
      if (!now || now.worktree !== REPO) {
        // Someone else owns it, or has not written `owner.json` yet: pick again, do not fail.
        if (attempt + 1 >= MAX_ATTEMPTS) {
          console.error(
            `dev-slot: could not settle on a slot after ${MAX_ATTEMPTS} attempts (contention). Retry, or run: node scripts/dev/dev-slot.mjs list`
          );
          process.exit(1);
        }
        return acquire(want, attempt + 1);
      }
    }
  }

  const owner = {
    worktree: REPO,
    branch: BRANCH,
    // The caller's long-lived pid, not `process.ppid`: a `--shell` subshell exits at once.
    pid: Number(opt('pid', process.ppid || process.pid)),
    slot: chosen,
    offset: offsetForSlot(chosen),
    startedAt: Number(process.env.DEV_SLOT_NOW || Date.now()),
  };
  fs.writeFileSync(ownerPath(chosen), `${JSON.stringify(owner, null, 2)}\n`);
  return owner;
}
