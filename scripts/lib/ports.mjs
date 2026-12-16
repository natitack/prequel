/** The dev ports a config file declares, and the ports reserved without one. */

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, readAllWorkerConfigs } from './wrangler-scan.mjs';

/** Vite's default when `defineClientViteConfig` is called without a port. */
export const DEFAULT_VITE_PORT = 5173;

/** Published on the host: containers running side by side need different numbers. */
export const FRONT_DOOR_PORT = 1910;

export const DESIGN_LAB_PORT = 5198;

/** Ports in no config file, off-limits to the allocator; `boundBy` says who binds each. */

export const RESERVED_PORTS = [
  {
    port: FRONT_DOOR_PORT,
    label: 'dev front door (scripts/dev/front-door.mjs, shared by every slot)',
    boundBy: 'external',
    slotShifted: false,
  },
  {
    port: DESIGN_LAB_PORT,
    label: 'design lab (pnpm --filter @lab/ui dev)',
    boundBy: 'external',
    slotShifted: false,
  },
];

export const reservedPortNumbers = () => RESERVED_PORTS.map((r) => r.port);

const readIfExists = (relPath) => {
  const full = join(ROOT, relPath);
  return existsSync(full) ? readFileSync(full, 'utf8') : null;
};

/** The worker's Vite port, or Vite's default; null when it has no vite.config.ts. */
export function scrapeVitePort(dir) {
  const src = readIfExists(`workers/${dir}/vite.config.ts`);
  if (src === null) return null;
  const match = /\bport:\s*(\d+)/.exec(src);
  return match ? Number(match[1]) : DEFAULT_VITE_PORT;
}

export function scrapeApiProxyPort(dir) {
  const src = readIfExists(`workers/${dir}/vite.config.ts`);
  if (src === null) return null;
  const match = /\bapiProxyPort:\s*(\d+)/.exec(src);
  return match ? Number(match[1]) : null;
}

/** Every claimed port by kind; `exclude` drops a product being re-scaffolded from the sets. */
export function claimedPorts(configs = readAllWorkerConfigs(), { exclude = [] } = {}) {
  const skip = new Set(exclude);
  const byDir = {};
  const worker = [];
  const inspector = [];
  const vite = [];

  for (const [dir, cfg] of Object.entries(configs)) {
    if (skip.has(dir)) continue;
    const v = scrapeVitePort(dir);
    byDir[dir] = { worker: cfg.dev.port, inspector: cfg.dev.inspectorPort, vite: v };
    if (typeof cfg.dev.port === 'number') worker.push(cfg.dev.port);
    if (typeof cfg.dev.inspectorPort === 'number') inspector.push(cfg.dev.inspectorPort);
    if (typeof v === 'number') vite.push(v);
  }

  const asc = (a, b) => a - b;
  return {
    worker: worker.sort(asc),
    inspector: inspector.sort(asc),
    vite: vite.sort(asc),
    byDir,
  };
}
