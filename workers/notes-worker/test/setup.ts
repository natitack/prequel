import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach } from 'vitest';

// Loaded at build time, so the tests run against the schema a deploy applies.
const migrations = import.meta.glob<string>('../migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
});

function statementsOf(sql: string): string[] {
  // Comments go first, so a `;` inside one cannot split a statement.
  return sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
}

beforeAll(async () => {
  for (const file of Object.keys(migrations).sort()) {
    for (const statement of statementsOf(migrations[file]!)) {
      await env.NOTES_DB.prepare(statement).run();
    }
  }
});

beforeEach(async () => {
  await env.NOTES_DB.prepare('DELETE FROM notes').run();
});
