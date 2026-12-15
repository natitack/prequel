import { describe, expect, it } from 'vitest';
import { PRODUCTS } from '../src/registry.js';
import {
  MAINTENANCE_ACTIONS,
  isEnvName,
  isMaintenanceAction,
  maintenanceCommand,
} from '../src/ops.js';

describe('maintenanceCommand', () => {
  it('writes the key for `on`, deletes it for `off`, reads it for `status`', () => {
    expect(maintenanceCommand('notes', 'on')).toEqual([
      'wrangler',
      'kv',
      'key',
      'put',
      'maintenance:notes:enabled',
      'true',
      '--binding',
      'CONTROL_KV',
      '--config',
      'workers/api-gateway-worker/wrangler.toml',
      '--env',
      'production',
      '--remote',
    ]);
    expect(maintenanceCommand('notes', 'off')).toContain('delete');
    expect(maintenanceCommand('notes', 'status')).toContain('get');
    // Absence IS the off state, so `off` must never write a literal "false".
    expect(maintenanceCommand('notes', 'off')).not.toContain('false');
    expect(maintenanceCommand('notes', 'status')).not.toContain('true');
  });

  it('uses each product’s own maintenance key', () => {
    // The point of the manifest: one product can be down while others serve.
    const keys = PRODUCTS.map((p) => maintenanceCommand(p.id, 'on')[4]);
    expect(keys).toEqual(PRODUCTS.map((p) => p.maintenanceFlagKey));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('defaults to production and targets miniflare only for local', () => {
    expect(maintenanceCommand('notes', 'on')).toContain('production');
    expect(maintenanceCommand('notes', 'on')).toContain('--remote');
    expect(maintenanceCommand('notes', 'on', 'staging')).toContain('staging');
    expect(maintenanceCommand('notes', 'on', 'staging')).toContain('--remote');

    // Local is wrangler's top-level config; the wrangler configs declare no `local` env.
    const local = maintenanceCommand('notes', 'on', 'local');
    expect(local).toContain('--local');
    expect(local).not.toContain('--remote');
    expect(local).not.toContain('--env');
  });

  it('builds a command for EVERY product in the registry', () => {
    // A product with a manifest key but no command could not be put into maintenance at all.
    for (const product of PRODUCTS) {
      for (const action of MAINTENANCE_ACTIONS) {
        const argv = maintenanceCommand(product.id, action);
        expect(argv[0]).toBe('wrangler');
        expect(argv).toContain(product.maintenanceFlagKey);
      }
    }
  });

  it('throws on an unknown product rather than silently targeting nothing', () => {
    expect(() => maintenanceCommand('nope', 'on')).toThrow(/unknown product id/);
  });
});

describe('argument guards', () => {
  it('accepts only real actions and env names', () => {
    expect(isMaintenanceAction('on')).toBe(true);
    expect(isMaintenanceAction('status')).toBe(true);
    expect(isMaintenanceAction('enable')).toBe(false);
    expect(isMaintenanceAction('')).toBe(false);

    expect(isEnvName('production')).toBe(true);
    expect(isEnvName('local')).toBe(true);
    expect(isEnvName('prod')).toBe(false);
    expect(isEnvName('')).toBe(false);
  });
});
