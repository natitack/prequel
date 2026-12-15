/**
 * Dev-port slots: each slot shifts every port by `SLOT_STRIDE * slot`, so worktrees run at once.
 * Offsets apply at runtime, never to config/product-topology.json, the source of truth.
 */

import { createHash } from 'node:crypto';
import { basename, join } from 'node:path';
import { homedir } from 'node:os';

/** 1000 clears the scaffolder's port bands (`PORT_RANGES`) and stays under the ephemeral range. */
export const SLOT_STRIDE = 1000;

export const MAX_SLOTS = 3;

export const offsetForSlot = (slot) => SLOT_STRIDE * slot;

export const shiftPort = (base, offset) => (base ? base + offset : base);

export const slotForOffset = (offset) => Math.floor(offset / SLOT_STRIDE);

export function offsetFromEnv(env = process.env) {
  const raw = env.DEV_PORT_OFFSET;
  if (raw === undefined || raw === '') return 0;
  const n = Number(raw);
  const max = (MAX_SLOTS - 1) * SLOT_STRIDE;
  if (!Number.isInteger(n) || n < 0 || n > max || n % SLOT_STRIDE !== 0) {
    throw new Error(
      `DEV_PORT_OFFSET must be an integer 0..${max} in steps of ${SLOT_STRIDE} (got ${JSON.stringify(raw)})`
    );
  }
  return n;
}

/** Keyed by worktree path: wrangler's default registry is global, keyed by worker name. */
export function registryPathFor(repoRoot) {
  const slug = `${basename(repoRoot)}-${createHash('sha256').update(repoRoot).digest('hex').slice(0, 8)}`;
  const cacheHome = process.env.XDG_CACHE_HOME || join(homedir(), '.cache');
  return join(cacheHome, 'prequel', 'wrangler-registry', slug);
}

export function slotsDir() {
  const cacheHome = process.env.XDG_CACHE_HOME || join(homedir(), '.cache');
  return join(cacheHome, 'prequel', 'dev-slots');
}
