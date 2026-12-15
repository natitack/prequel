import { env } from 'cloudflare:workers';
import { realmsInUse, authDbBindingName } from '@workers/product-manifest';
import { beforeAll } from 'vitest';

/** Every migration, in filename order: a glob, so a new one cannot be silently left out. */
const migrations: string[] = Object.entries(
  import.meta.glob('../migrations/*.sql', { query: '?raw', import: 'default', eager: true })
)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([, sql]) => sql as string);

/** Every realm's auth DB shares one Better Auth schema, so every bound realm is migrated here. */
// A hand-listed realm would stay unmigrated without failing anything.
function realmDatabases(): D1Database[] {
  const bindings = env as unknown as Record<string, D1Database | undefined>;
  return realmsInUse()
    .map((realm) => bindings[authDbBindingName(realm)])
    .filter((db): db is D1Database => Boolean(db));
}

function stripComments(sql: string): string {
  return sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .trim();
}

/** Apply the Better Auth migrations to one realm DB, tolerating already-applied statements. */
async function applyMigrations(db: D1Database): Promise<void> {
  for (const sql of migrations) {
    const statements = sql
      .split(';')
      .map((s: string) => stripComments(s))
      .filter((s: string) => s.length > 0);

    for (const statement of statements) {
      let safeStatement = statement;
      const upper = statement.toUpperCase();

      // Add `IF NOT EXISTS` so a re-run is harmless; `UNIQUE` and partial indexes are covered too.
      if (upper.startsWith('CREATE TABLE ') && !upper.includes('IF NOT EXISTS')) {
        safeStatement = statement.replace(/CREATE TABLE /i, 'CREATE TABLE IF NOT EXISTS ');
      } else if (upper.startsWith('CREATE INDEX ') && !upper.includes('IF NOT EXISTS')) {
        safeStatement = statement.replace(/CREATE INDEX /i, 'CREATE INDEX IF NOT EXISTS ');
      } else if (upper.startsWith('CREATE UNIQUE INDEX ') && !upper.includes('IF NOT EXISTS')) {
        safeStatement = statement.replace(
          /CREATE UNIQUE INDEX /i,
          'CREATE UNIQUE INDEX IF NOT EXISTS '
        );
      }

      try {
        await db.prepare(safeStatement).run();
      } catch (err) {
        // D1 throws on a duplicate column, so ALTER TABLE re-runs are made tolerant.
        const msg = err instanceof Error ? err.message : String(err);
        const isAlter = upper.startsWith('ALTER TABLE ');
        const isDuplicate = msg.includes('duplicate column') || msg.includes('already exists');
        if (!(isAlter && isDuplicate)) {
          throw err;
        }
      }
    }
  }
}

beforeAll(async () => {
  for (const db of realmDatabases()) {
    await applyMigrations(db);
  }
});
