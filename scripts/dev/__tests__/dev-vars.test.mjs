import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { localValue, mergeDevVars, parseDevVars, planDevVars } from '../dev-vars.mjs';

const SCRIPT = join(import.meta.dirname, '..', 'dev-vars.mjs');

/** A random source that counts, so each generated value is distinct and predictable. */
function counter() {
  let n = 0;
  return () => `generated-${++n}`;
}

const config = (dir, required) => ({ dir, secretsRequired: { local: required } });

describe('parseDevVars', () => {
  it('reads NAME=value lines, skipping blanks and comments, and keeps an empty value', () => {
    const vars = parseDevVars('# a comment\n\nA=1\nB = two\nEMPTY=\nexport C="three"\n');
    expect([...vars]).toEqual([
      ['A', '1'],
      ['B', 'two'],
      ['EMPTY', ''],
      ['C', 'three'],
    ]);
  });

  it('reads nothing from no file', () => {
    expect(parseDevVars(null).size).toBe(0);
  });
});

describe('localValue', () => {
  const env = {};

  it('generates a secret, a token and a key', () => {
    for (const name of ['GATEWAY_SECRET', 'DEBUG_AUTH_TOKEN', 'SOME_API_KEY']) {
      expect(localValue(name, { env, random: () => 'r' })).toBe('r');
    }
  });

  it('names the product owner from PREQUEL_OWNER_EMAIL, or a placeholder without it', () => {
    expect(localValue('NOTES_OWNER_EMAILS', { env, random: () => 'r' })).toBe('owner@example.com');
    expect(
      localValue('NOTES_OWNER_EMAILS', {
        env: { PREQUEL_OWNER_EMAIL: 'me@example.org' },
        random: () => 'r',
      })
    ).toBe('me@example.org');
  });

  it('leaves ALLOWED_ORIGINS and any other plain name empty', () => {
    expect(localValue('ALLOWED_ORIGINS', { env, random: () => 'r' })).toBe('');
    expect(localValue('SOMETHING_ELSE', { env, random: () => 'r' })).toBe('');
  });

  it('makes a real random value by default: long, distinct, and safe in a dotenv line', () => {
    const a = localValue('BETTER_AUTH_SECRET', { env });
    const b = localValue('BETTER_AUTH_SECRET', { env });
    expect(a).toMatch(/^[\w-]{43}$/);
    expect(a).not.toBe(b);
  });
});

describe('mergeDevVars', () => {
  it('appends only the names the file lacks, and never rewrites a value', () => {
    const before = '# mine\nA=kept\nB=\n';
    const { text, added } = mergeDevVars(before, [
      ['A', 'new'],
      ['B', 'new'],
      ['C', 'three'],
    ]);
    expect(added).toEqual(['C']);
    expect(text).toBe('# mine\nA=kept\nB=\nC=three\n');
  });

  it('writes a new file with a header, and a file without a final newline gains one', () => {
    expect(mergeDevVars(null, [['A', '1']]).text).toMatch(/^(# .*\n)+A=1\n$/);
    expect(mergeDevVars('A=1', [['B', '2']]).text).toBe('A=1\nB=2\n');
  });

  it('changes nothing when every name is present', () => {
    expect(mergeDevVars('A=1\n', [['A', '2']])).toEqual({ text: 'A=1\n', added: [] });
  });
});

describe('planDevVars', () => {
  const configs = {
    'api-gateway-worker': config('api-gateway-worker', [
      'GATEWAY_SECRET',
      'BETTER_AUTH_SECRET',
      'NOTES_OWNER_EMAILS',
      'ALLOWED_ORIGINS',
    ]),
    'notes-worker': config('notes-worker', ['GATEWAY_SECRET', 'DEBUG_AUTH_TOKEN']),
    'notes-app-worker': config('notes-app-worker', null),
  };

  it('gives every worker its [secrets] required names, one value per name across workers', () => {
    const plan = planDevVars(configs, { env: {}, existing: {}, random: counter() });
    expect(Object.keys(plan).sort()).toEqual(['api-gateway-worker', 'notes-worker']);
    const gateway = parseDevVars(plan['api-gateway-worker'].text);
    const notes = parseDevVars(plan['notes-worker'].text);
    expect(gateway.get('GATEWAY_SECRET')).toBe(notes.get('GATEWAY_SECRET'));
    expect(gateway.get('GATEWAY_SECRET')).not.toBe(gateway.get('BETTER_AUTH_SECRET'));
    expect(gateway.get('NOTES_OWNER_EMAILS')).toBe('owner@example.com');
    expect(gateway.get('ALLOWED_ORIGINS')).toBe('');
    expect(plan['notes-worker'].added).toEqual(['GATEWAY_SECRET', 'DEBUG_AUTH_TOKEN']);
  });

  it("reuses a value another worker's file already holds, so a shared secret stays shared", () => {
    const plan = planDevVars(configs, {
      env: {},
      existing: { 'notes-worker': 'GATEWAY_SECRET=from-notes\n' },
      random: counter(),
    });
    expect(parseDevVars(plan['api-gateway-worker'].text).get('GATEWAY_SECRET')).toBe('from-notes');
    expect(plan['notes-worker'].added).toEqual(['DEBUG_AUTH_TOKEN']);
  });

  it('names a shared secret the files disagree on, and rewrites neither', () => {
    const existing = {
      'api-gateway-worker': 'GATEWAY_SECRET=one\n',
      'notes-worker': 'GATEWAY_SECRET=two\n',
    };
    const plan = planDevVars(configs, { env: {}, existing, random: counter() });
    expect(plan.conflicts).toEqual(['GATEWAY_SECRET']);
    expect(parseDevVars(plan['notes-worker'].text).get('GATEWAY_SECRET')).toBe('two');
  });

  it('is idempotent: a second plan over the first adds nothing', () => {
    const first = planDevVars(configs, { env: {}, existing: {}, random: counter() });
    const existing = Object.fromEntries(
      Object.entries(first)
        .filter(([dir]) => dir !== 'conflicts')
        .map(([dir, { text }]) => [dir, text])
    );
    const second = planDevVars(configs, { env: {}, existing, random: counter() });
    expect(second['api-gateway-worker']).toEqual({
      text: existing['api-gateway-worker'],
      added: [],
    });
    expect(second['notes-worker'].added).toEqual([]);
  });
});

describe('dev-vars.mjs, run against a synthetic repository', () => {
  const root = mkdtempSync(join(tmpdir(), 'dev-vars-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  const worker = (dir, toml) => {
    mkdirSync(join(root, 'workers', dir), { recursive: true });
    writeFileSync(join(root, 'workers', dir, 'wrangler.toml'), toml);
  };
  worker(
    'api-gateway-worker',
    'name = "api-gateway-worker"\n[secrets]\nrequired = [\n  "GATEWAY_SECRET",\n  "NOTES_OWNER_EMAILS",\n]\n'
  );
  worker('notes-worker', 'name = "notes-worker"\n[secrets]\nrequired = ["GATEWAY_SECRET"]\n');
  worker('notes-app-worker', 'name = "notes-app-worker"\n');

  const run = (env = {}) =>
    spawnSync(process.execPath, [SCRIPT], {
      encoding: 'utf8',
      env: { ...process.env, DEV_VARS_ROOT: root, ...env },
    });
  const read = (dir) => readFileSync(join(root, 'workers', dir, '.dev.vars'), 'utf8');

  it('writes each file owner-only, says what it added, and leaves a worker with no secrets alone', () => {
    const result = run({ PREQUEL_OWNER_EMAIL: 'me@example.org' });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toMatch(
      /api-gateway-worker\/\.dev\.vars: \+GATEWAY_SECRET, NOTES_OWNER_EMAILS/
    );
    expect(parseDevVars(read('api-gateway-worker')).get('NOTES_OWNER_EMAILS')).toBe(
      'me@example.org'
    );
    expect(parseDevVars(read('api-gateway-worker')).get('GATEWAY_SECRET')).toBe(
      parseDevVars(read('notes-worker')).get('GATEWAY_SECRET')
    );
    expect(statSync(join(root, 'workers', 'notes-worker', '.dev.vars')).mode & 0o777).toBe(0o600);
    expect(() => read('notes-app-worker')).toThrow();
  });

  it('changes nothing on a second run', () => {
    const before = read('api-gateway-worker');
    const result = run();
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/up to date/);
    expect(read('api-gateway-worker')).toBe(before);
  });

  it('warns about a shared secret the workers disagree on, and still exits 0', () => {
    writeFileSync(join(root, 'workers', 'notes-worker', '.dev.vars'), 'GATEWAY_SECRET=other\n');
    const result = run();
    expect(result.status).toBe(0);
    expect(result.stderr).toMatch(/GATEWAY_SECRET differs between workers/);
    expect(read('notes-worker')).toBe('GATEWAY_SECRET=other\n');
  });
});
