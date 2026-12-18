import { describe, it, expect } from 'vitest';
import {
  D1_ENVS,
  d1Block,
  d1DatabaseName,
  d1DatabasesToCreate,
  d1Header,
  envOwnerVarLine,
  findBinding,
  headerPath,
  insertAfterLastEntry,
  insertInterfaceMember,
} from '../src/scaffold/index.js';

describe('d1DatabaseName / d1DatabasesToCreate', () => {
  it('suffixes local with -dev and staging with -staging', () => {
    expect(d1DatabaseName('atlas', 'production')).toBe('auth-atlas-db');
    expect(d1DatabaseName('atlas', 'staging')).toBe('auth-atlas-db-staging');
    // Not production's: `wrangler d1 execute` without `--env` resolves the top-level block,
    // so naming production there writes to it (C18).
    expect(d1DatabaseName('atlas', 'local')).toBe('auth-atlas-db-dev');
  });

  it('creates one database per env block', () => {
    expect(d1DatabasesToCreate('atlas')).toEqual([
      'auth-atlas-db-dev',
      'auth-atlas-db-staging',
      'auth-atlas-db',
    ]);
    expect(new Set(d1DatabasesToCreate('atlas')).size).toBe(D1_ENVS.length);
  });

  it('prefixes every environment database name when a project prefix is set', () => {
    expect(d1DatabasesToCreate('atlas', 'acme')).toEqual([
      'acme-auth-atlas-db-dev',
      'acme-auth-atlas-db-staging',
      'acme-auth-atlas-db',
    ]);
    expect(d1Block('atlas', 'AUTH_DB_ATLAS', 'production', { prefix: 'acme' })).toContain(
      'database_name = "acme-auth-atlas-db"'
    );
  });
});

describe('d1Header', () => {
  it('uses the top-level array for local and an env-scoped one otherwise', () => {
    expect(d1Header('local')).toBe('[[d1_databases]]');
    expect(d1Header('staging')).toBe('[[env.staging.d1_databases]]');
    expect(d1Header('production')).toBe('[[env.production.d1_databases]]');
  });
});

describe('d1Block', () => {
  it('always sets migrations_dir — C2 fails a block without it', () => {
    // Every realm shares the Better Auth schema and the migration fan-out
    // applies the same directory to each, so this is not optional.
    for (const env of D1_ENVS) {
      expect(d1Block('atlas', 'AUTH_DB_ATLAS', env)).toContain('migrations_dir = "migrations"');
    }
  });

  it('binds by name alone, with no database_id, as C2 requires', () => {
    // `wrangler deploy` provisions the database by name and binds it on first deploy.
    for (const env of D1_ENVS) {
      expect(d1Block('atlas', 'AUTH_DB_ATLAS', env)).not.toContain('database_id');
    }
  });

  it('indents every line when asked (check C2 prints its fix indented)', () => {
    const lines = d1Block('atlas', 'AUTH_DB_ATLAS', 'local', { indent: '  ' }).split('\n');
    expect(lines).toHaveLength(4);
    for (const line of lines) expect(line.startsWith('  ')).toBe(true);
  });

  it('produces a block the wrangler scanner can read back', () => {
    const block = d1Block('atlas', 'AUTH_DB_ATLAS', 'staging');
    expect(block.split('\n')[0]).toBe('[[env.staging.d1_databases]]');
    expect(block).toContain('binding = "AUTH_DB_ATLAS"');
    expect(block).toContain('database_name = "auth-atlas-db-staging"');
  });
});

describe('envOwnerVarLine', () => {
  it('declares the var OPTIONAL on Env', () => {
    // Optional on purpose: a product may be absent from a given deploy, and an
    // absent owner var must 503 that product's owner gate rather than 500 the
    // whole worker at envValidator time.
    const line = envOwnerVarLine('Atlas', 'ATLAS_OWNER_EMAILS');
    expect(line).toContain('ATLAS_OWNER_EMAILS?: string;');
    expect(line).toContain('Atlas');
  });
});

// ---------------------------------------------------------------------------
// The line-level TOML splice — the code that appends into [env.production]
// ---------------------------------------------------------------------------

const GATEWAY_TOML = `# api-gateway — comments and formatting are load-bearing here.
name = "api-gateway-worker"

[[d1_databases]]
binding = "AUTH_DB"
database_name = "auth-db"
migrations_dir = "migrations"

# The notes realm's own store.
[[d1_databases]]
binding = "AUTH_DB_NOTES"
database_name = "auth-notes-db"
migrations_dir = "migrations"

[env.production]
name = "api-gateway-worker"

[[env.production.d1_databases]]
binding = "AUTH_DB"
database_name = "auth-db"
migrations_dir = "migrations"
`;

describe('headerPath', () => {
  it('normalizes both table and array-of-table headers', () => {
    expect(headerPath('[env.staging]')).toBe('env.staging');
    expect(headerPath('[[env.staging.d1_databases]]')).toBe('env.staging.d1_databases');
    expect(headerPath('binding = "AUTH_DB"')).toBeNull();
    expect(headerPath('')).toBeNull();
  });
});

describe('findBinding — the read that makes insertion idempotent', () => {
  it('finds a binding only inside its own section', () => {
    expect(findBinding(GATEWAY_TOML, 'd1_databases', 'AUTH_DB_NOTES')).not.toBeNull();
    expect(findBinding(GATEWAY_TOML, 'env.production.d1_databases', 'AUTH_DB')).not.toBeNull();
    // Present at top level, absent from production — the exact half-wired state
    // an interrupted run leaves behind, and why each env is its own unit.
    expect(findBinding(GATEWAY_TOML, 'env.production.d1_databases', 'AUTH_DB_NOTES')).toBeNull();
    expect(findBinding(GATEWAY_TOML, 'd1_databases', 'AUTH_DB_ATLAS')).toBeNull();
  });
});

describe('insertAfterLastEntry', () => {
  it('appends after the last entry of the section, leaving every other byte alone', () => {
    const block = d1Block('atlas', 'AUTH_DB_ATLAS', 'production');
    const result = insertAfterLastEntry(GATEWAY_TOML, 'env.production.d1_databases', block);
    expect(result.error).toBeUndefined();

    const text = result.text as string;
    expect(text).toContain('binding = "AUTH_DB_ATLAS"');
    // Nothing pre-existing moved or changed.
    expect(text).toContain('# api-gateway — comments and formatting are load-bearing here.');
    expect(text).toContain("# The notes realm's own store.");
    expect(text).toContain(
      '[[env.production.d1_databases]]\nbinding = "AUTH_DB"\ndatabase_name = "auth-db"\n'
    );
    // The new block is inside [env.production…], not the top-level array.
    const prodIdx = text.indexOf('[env.production]');
    expect(text.indexOf('AUTH_DB_ATLAS')).toBeGreaterThan(prodIdx);
  });

  it('inserts into the TOP-LEVEL array without straying into an env block', () => {
    const block = d1Block('atlas', 'AUTH_DB_ATLAS', 'local');
    const text = insertAfterLastEntry(GATEWAY_TOML, 'd1_databases', block).text as string;
    // Must land before [env.production], i.e. still in the local section.
    expect(text.indexOf('AUTH_DB_ATLAS')).toBeLessThan(text.indexOf('[env.production]'));
  });

  it('reports a missing anchor rather than guessing', () => {
    const result = insertAfterLastEntry(GATEWAY_TOML, 'env.staging.d1_databases', 'x');
    expect(result.text).toBeUndefined();
    expect(result.error).toMatch(/no existing/);
  });

  it('is stable — inserting the same block twice is caught by findBinding first', () => {
    const block = d1Block('atlas', 'AUTH_DB_ATLAS', 'production');
    const once = insertAfterLastEntry(GATEWAY_TOML, 'env.production.d1_databases', block)
      .text as string;
    expect(findBinding(once, 'env.production.d1_databases', 'AUTH_DB_ATLAS')).not.toBeNull();
  });
});

describe('insertInterfaceMember', () => {
  const ENV_TS = `export interface Env extends ServiceAuthEnv {
  AUTH_DB: D1Database;
  /** Ledger realm owner. */
  LEDGER_OWNER_EMAIL?: string;
  NOTES_OWNER_EMAILS?: string;
  WORKER_ID: string;
}
`;

  it('inserts after the last matching member', () => {
    const text = insertInterfaceMember(
      ENV_TS,
      'Env',
      envOwnerVarLine('Atlas', 'ATLAS_OWNER_EMAILS'),
      /_OWNER_EMAILS?\??:\s*string;/
    ).text as string;
    expect(text).toContain('ATLAS_OWNER_EMAILS?: string;');
    // Placed after NOTES_OWNER_EMAILS, before the unrelated WORKER_ID.
    expect(text.indexOf('ATLAS_OWNER_EMAILS')).toBeGreaterThan(text.indexOf('NOTES_OWNER_EMAILS'));
    expect(text.indexOf('ATLAS_OWNER_EMAILS')).toBeLessThan(text.indexOf('WORKER_ID'));
  });

  it('falls back to the end of the interface when nothing matches', () => {
    const text = insertInterfaceMember(ENV_TS, 'Env', '  FOO?: string;', /NOTHING_MATCHES/)
      .text as string;
    expect(text).toContain('FOO?: string;');
    expect(text.indexOf('FOO')).toBeLessThan(text.indexOf('}'));
  });

  it('reports a missing interface rather than corrupting the file', () => {
    expect(insertInterfaceMember(ENV_TS, 'Nope', 'x', /y/).error).toMatch(/not found/);
  });
});
