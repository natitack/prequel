#!/usr/bin/env node

/**
 * One name addresses one database in one environment. A D1 binding is bound by `database_name`
 * alone: `wrangler deploy` provisions the database by name and binds it, so a committed
 * `database_id` names one account's database, and one name in two environments is one database
 * the two share. Offline, since a lookup needs credentials.
 */

import { ENVS, listWorkerDirs, readWorkerConfig } from '../lib/wrangler-scan.mjs';

/** Every `[[d1_databases]]` entry, flattened. Env is kept: the fix differs by env. */
export function d1Bindings(configs) {
  const rows = [];
  for (const cfg of configs) {
    for (const env of ENVS) {
      for (const binding of cfg.d1[env]) {
        rows.push({
          worker: cfg.dir,
          path: `${cfg.path}/wrangler.toml`,
          env,
          binding: binding.binding,
          name: binding.databaseName,
          id: binding.databaseId,
        });
      }
    }
  }
  return rows;
}

const at = (r) => `${r.path} [${r.env}] ${r.binding}`;

/** Returns findings rather than printing them. */
export function d1Findings(rows) {
  const findings = [];

  for (const r of rows) {
    if (r.id !== null) {
      findings.push({
        rule: 'committed-database-id',
        name: r.name ?? r.binding,
        detail: `${at(r)} sets database_id — remove it: wrangler provisions and binds the database by name, and an id names one account's database.`,
      });
    }
    if (r.name === null) {
      findings.push({
        rule: 'binding-without-name',
        name: r.binding,
        detail: `${at(r)} sets no database_name — the name is what wrangler provisions it by and what \`wrangler d1 <cmd> <name>\` resolves.`,
      });
    }
  }

  const envsByName = new Map();
  for (const r of rows) {
    if (r.name === null) continue;
    if (!envsByName.has(r.name)) envsByName.set(r.name, []);
    envsByName.get(r.name).push(r);
  }
  for (const [name, group] of envsByName) {
    const envs = [...new Set(group.map((r) => r.env))];
    if (envs.length < 2) continue;
    findings.push({
      rule: 'name-in-two-environments',
      name,
      detail:
        `database_name "${name}" is bound in ${envs.join(' and ')}, so those environments share ` +
        'one database:\n' +
        group
          .map((r) => `        ${at(r)}`)
          .sort()
          .join('\n') +
        `\n      Give each environment its own name (local "${name}-dev", staging "${name}-staging").`,
    });
  }

  return findings;
}

function main() {
  const rows = d1Bindings(listWorkerDirs().map(readWorkerConfig));

  // No readable bindings is a broken scan, not a clean tree.
  if (rows.length === 0) {
    console.error(
      'D1 check found no [[d1_databases]] bindings at all across workers/*/wrangler.toml.\n' +
        'That is a broken scan rather than a clean tree — refusing rather than reporting 0.'
    );
    process.exit(1);
  }

  const findings = d1Findings(rows);
  if (findings.length > 0) {
    console.error('D1 database bindings disagree:\n');
    for (const f of findings) console.error(`  ✗ [${f.rule}] ${f.detail}\n`);
    console.error(
      `${findings.length} problem(s) across ${rows.length} D1 binding(s). ` +
        'See docs/oracles.md § D1 database identity.'
    );
    process.exit(1);
  }

  const names = new Set(rows.map((r) => r.name)).size;
  console.log(
    `D1 bindings agree: ${rows.length} binding(s), ${names} database name(s), ` +
      'each bound by name in exactly one environment.'
  );
}

if (import.meta.url === `file://${process.argv[1]}`) main();
