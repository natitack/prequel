/**
 * The D1 rules in check-d1-databases.mjs. The violation cases come first: the rules must catch
 * them, and only then leave the clean ones alone.
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from '../../lib/repo-root.mjs';
import { d1Findings } from '../check-d1-databases.mjs';

const row = (env, name, { id = null, worker = 'w' } = {}) => ({
  worker,
  path: `workers/${worker}/wrangler.toml`,
  env,
  binding: 'DB',
  name,
  id,
});

/** The sorted rule names reported, comma-joined ("" = clean). */
const rules = (rows) =>
  d1Findings(rows)
    .map((f) => f.rule)
    .sort()
    .join(',');

describe('d1-databases: the violations', () => {
  it('a committed database_id is caught, in any env', () => {
    expect(rules([row('staging', 'notes-db-staging', { id: 'a'.repeat(32) })])).toBe(
      'committed-database-id'
    );
  });

  it('a binding with no database_name is caught', () => {
    expect(rules([row('local', null)])).toBe('binding-without-name');
  });

  it('staging and production under one name is caught once, naming both', () => {
    const f = d1Findings([row('staging', 'notes-db'), row('production', 'notes-db')]);
    expect(f.map((x) => x.rule)).toEqual(['name-in-two-environments']);
    expect(f[0].detail).toContain('bound in staging and production');
  });

  it('local sharing the production name is caught', () => {
    expect(rules([row('local', 'notes-db'), row('production', 'notes-db')])).toBe(
      'name-in-two-environments'
    );
  });
});

describe('d1-databases: what it must leave alone', () => {
  it('a name per env, and no ids, is clean', () => {
    expect(
      rules([
        row('local', 'notes-db-dev'),
        row('staging', 'notes-db-staging'),
        row('production', 'notes-db'),
      ])
    ).toBe('');
  });

  // Two workers sharing one database in one env is a real pattern.
  it('two workers binding the same database in one env is clean', () => {
    expect(
      rules([row('production', 'shared-db'), row('production', 'shared-db', { worker: 'v' })])
    ).toBe('');
  });

  it('an empty row list yields no findings', () => {
    expect(rules([])).toBe('');
  });

  it('the actual workers/*/wrangler.toml tree passes', () => {
    const r = spawnSync('node', [join(REPO_ROOT, 'scripts', 'oracles', 'check-d1-databases.mjs')], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
  });
});
