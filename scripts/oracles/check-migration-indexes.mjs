#!/usr/bin/env node
/**
 * Does a table rebuilt by create-copy-drop-rename come back with every index it had? `DROP TABLE`
 * takes its indexes with it, and nothing fails when they are not recreated. A rebuild is a drop of
 * `t` with a rename into `t` in the same file; a deletion, with no rename, owes nothing.
 * Indexes accumulate across files, so every migration is walked in order. A text scanner: an index
 * it cannot see is one it does not demand, so the failure mode is a missed finding.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOTS = ['workers'];

export function stripComments(sql) {
  return String(sql ?? '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ');
}

const CREATE_INDEX =
  /CREATE\s+(?:UNIQUE\s+)?INDEX(?:\s+IF\s+NOT\s+EXISTS)?\s+([A-Za-z0-9_]+)\s+ON\s+([A-Za-z0-9_]+)/gi;
const DROP_INDEX = /DROP\s+INDEX(?:\s+IF\s+EXISTS)?\s+([A-Za-z0-9_]+)/gi;
const DROP_TABLE = /DROP\s+TABLE(?:\s+IF\s+EXISTS)?\s+([A-Za-z0-9_]+)/gi;
const RENAME_TO = /ALTER\s+TABLE\s+([A-Za-z0-9_]+)\s+RENAME\s+TO\s+([A-Za-z0-9_]+)/gi;

const all = (re, text) => [...String(text).matchAll(re)];

export function workspacesWithMigrations(root = '.') {
  return ROOTS.flatMap((area) => {
    const base = join(root, area);
    if (!existsSync(base)) return [];
    return readdirSync(base, { withFileTypes: true })
      .filter((e) => e.isDirectory() && existsSync(join(base, e.name, 'migrations')))
      .map((e) => `${area}/${e.name}`)
      .sort();
  });
}

export function migrationsOf(workspace, root = '.') {
  const dir = join(root, workspace, 'migrations');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.sql') && !f.endsWith('.down.sql'))
    .sort()
    .map((f) => ({
      file: `${workspace}/migrations/${f}`,
      sql: readFileSync(join(dir, f), 'utf8'),
    }));
}

/** Reports each rebuild that lost an index; the `table -> Set(index)` model spans all files. */
export function lostIndexes(migrations) {
  const held = new Map();
  const findings = [];
  const add = (table, index) => {
    if (!held.has(table)) held.set(table, new Set());
    held.get(table).add(index);
  };

  for (const { file, sql } of migrations) {
    const text = stripComments(sql);
    const renamedInto = new Set(all(RENAME_TO, text).map((m) => m[2]));
    // Indexes this file creates land on the final name: a rebuild recreates them after its rename.
    const createdHere = new Map();
    for (const [, index, table] of all(CREATE_INDEX, text)) {
      if (!createdHere.has(table)) createdHere.set(table, new Set());
      createdHere.get(table).add(index);
    }

    for (const [, table] of all(DROP_TABLE, text)) {
      const before = held.get(table) ?? new Set();
      const rebuild = renamedInto.has(table);
      const after = createdHere.get(table) ?? new Set();
      if (rebuild) {
        const lost = [...before].filter((i) => !after.has(i));
        if (lost.length > 0) findings.push({ file, table, lost, had: [...before] });
        held.set(table, new Set(after));
      } else {
        held.delete(table);
      }
    }

    for (const [, index] of all(DROP_INDEX, text)) {
      for (const set of held.values()) set.delete(index);
    }
    for (const [table, set] of createdHere) for (const index of set) add(table, index);
  }
  return findings;
}

function main() {
  const root = '.';
  const workspaces = workspacesWithMigrations(root);
  const problems = [];
  let files = 0;
  for (const workspace of workspaces) {
    const migrations = migrationsOf(workspace, root);
    files += migrations.length;
    problems.push(...lostIndexes(migrations));
  }

  if (problems.length > 0) {
    for (const p of problems) {
      console.log(
        `::error file=${p.file}::[M1] ${p.file} — rebuilding \`${p.table}\` drops ` +
          `${p.lost.length} index(es) it does not recreate: ${p.lost.join(', ')}.\n` +
          `    \`DROP TABLE\` takes a table's indexes with it, and this file renames another table ` +
          `into \`${p.table}\` — so this is a REBUILD, and it owes every index the table had: ` +
          `${p.had.join(', ')}.\n` +
          `    Indexes accumulate across migrations, so recreating only the ones the file that ` +
          `CREATED the table made is the usual way to lose them. Add the missing ` +
          `\`CREATE INDEX IF NOT EXISTS\` statements after the rename.`
      );
    }
    console.log(`\n❌ migration indexes: ${problems.length} rebuild(s) lose an index.`);
    process.exit(1);
  }

  console.log(
    `✅ migration indexes: ${files} migration(s) across ${workspaces.length} workspace(s) — ` +
      `every table rebuilt by create-copy-drop-rename comes back with all of its indexes.`
  );
}

if (import.meta.url === `file://${process.argv[1]}`) main();
