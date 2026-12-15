import { describe, expect, it } from 'vitest';

import { parseArgs, runMaintenance, stateOf } from '../maintenance.mjs';

const IDS = ['notes', 'todo'];

describe('parseArgs', () => {
  it('takes one product and an action, on production by default', () => {
    expect(parseArgs(['--', 'notes', 'on'], IDS)).toEqual({
      products: ['notes'],
      action: 'on',
      env: 'production',
    });
  });

  it('takes --env anywhere on the line', () => {
    expect(parseArgs(['--env', 'staging', 'notes', 'off'], IDS).env).toBe('staging');
    expect(parseArgs(['notes', 'status', '--env', 'local'], IDS).env).toBe('local');
  });

  it('reads --all as every product, and only for status', () => {
    expect(parseArgs(['--all', 'status'], IDS).products).toEqual(IDS);
    expect(() => parseArgs(['--all', 'on'], IDS)).toThrow(/only with status/);
  });

  it('refuses an unknown product, action or environment, and anything extra', () => {
    expect(() => parseArgs(['nope', 'on'], IDS)).toThrow(/the products are: notes, todo/);
    expect(() => parseArgs(['notes', 'flip'], IDS)).toThrow(/usage/);
    expect(() => parseArgs(['notes', 'on', '--env', 'dev'], IDS)).toThrow(/--env must be/);
    expect(() => parseArgs(['notes', 'on', 'extra'], IDS)).toThrow(/usage/);
    expect(() => parseArgs([], IDS)).toThrow(/usage/);
  });
});

/** The argv `runMaintenance` hands its runner for one product. */
function argvFor(action, env) {
  let seen = [];
  runMaintenance({ products: ['notes'], action, env }, (argv) => {
    seen = argv;
    return { status: 0, stdout: '' };
  });
  return seen;
}

describe('the command it runs', () => {
  it("is the manifest's wrangler command against CONTROL_KV, remote for a deployed env", () => {
    const argv = argvFor('on', 'staging');
    expect(argv.slice(0, 4)).toEqual(['wrangler', 'kv', 'key', 'put']);
    expect(argv).toEqual(expect.arrayContaining(['--binding', 'CONTROL_KV', '--remote']));
    expect(argv[argv.indexOf('--env') + 1]).toBe('staging');
  });

  it('names no environment for a local flip, which wrangler keeps in miniflare', () => {
    const argv = argvFor('status', 'local');
    expect(argv).not.toContain('--env');
    expect(argv).toContain('--local');
  });
});

describe('runMaintenance', () => {
  it('prints each product’s state for status', () => {
    const answers = { 'maintenance:notes:enabled': 'true\n' };
    const result = runMaintenance(
      { products: ['notes'], action: 'status', env: 'production' },
      (argv) => ({ status: 0, stdout: answers[argv[4]] ?? 'Value not found\n' })
    );
    expect(result.code).toBe(0);
    expect(result.lines[0]).toMatch(/^notes\s+production\s+on$/);
  });

  it('says what it flipped, and fails naming a product whose command failed', () => {
    const ran = [];
    const result = runMaintenance(
      { products: ['notes', 'notes'], action: 'off', env: 'staging' },
      (argv) => (ran.push(argv[3]), { status: ran.length === 2 ? 1 : 0, stdout: '' })
    );
    expect(ran).toEqual(['delete', 'delete']);
    expect(result).toEqual({
      code: 1,
      lines: ['✓ notes (staging): maintenance off', '✗ notes (staging): wrangler exited 1'],
    });
  });
});

describe('stateOf', () => {
  it('is on only for a stored true', () => {
    expect(stateOf('true')).toBe('on');
    expect(stateOf('Value not found')).toBe('off');
    expect(stateOf('')).toBe('off');
  });
});
