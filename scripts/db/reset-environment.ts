#!/usr/bin/env node
/**
 * Clean-slate reset: wipes D1 databases and KV namespaces, then re-runs migrations.
 * `--local` and `--staging` only; production is refused. `pnpm run reset:local` is the usual entry.
 * Every database and namespace comes from config/product-topology.json and the wrangler files, so a
 * new one is reset without an edit here.
 */

import { execSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { readAllWorkerConfigs } from '../lib/wrangler-scan.mjs';

function resolveRepoRoot(): string {
  try {
    return execSync('git rev-parse --show-toplevel', { encoding: 'utf-8' }).trim();
  } catch {
    return process.cwd();
  }
}

interface DatabaseConfig {
  staging: string;
  workerPath: string;
  /** Repo-relative DROP script for the staging reset, or null to drop every table it lists. */
  dropScript: string | null;
}

interface Topology {
  databases: Array<{
    binding: string;
    workerPath: string;
    local: string | null;
    staging: string | null;
  }>;
  deployOrder: string[];
}

const ROOT = resolveRepoRoot();
const TOPOLOGY = JSON.parse(
  readFileSync(join(ROOT, 'config/product-topology.json'), 'utf-8')
) as Topology;

const DATABASES: Record<string, DatabaseConfig> = (() => {
  const map: Record<string, DatabaseConfig> = {};
  for (const db of TOPOLOGY.databases) {
    if (!db.local || !db.staging) continue;
    // Short display name: notes-db-dev -> notes-db, auth-notes-db-dev -> auth-notes-db.
    const name = db.local.replace(/-dev$/, '');
    // Realm auth stores share one Better Auth schema, so their drop is keyed by schema, not name.
    map[name] = {
      staging: db.staging,
      workerPath: db.workerPath,
      dropScript: db.binding.startsWith('AUTH_DB') ? 'scripts/db/drop-tables-auth.sql' : null,
    };
  }
  return map;
})();

/** Each staging KV binding once, with a wrangler file that declares it. */
const STAGING_KV: Array<{ binding: string; config: string }> = (() => {
  const seen = new Map<string, string>();
  const configs = Object.values(readAllWorkerConfigs()) as Array<{
    path: string;
    kv: Record<string, Array<{ binding: string }>>;
  }>;
  for (const cfg of configs) {
    for (const { binding } of cfg.kv.staging ?? []) {
      if (!seen.has(binding)) seen.set(binding, `${cfg.path}/wrangler.toml`);
    }
  }
  return [...seen].map(([binding, config]) => ({ binding, config }));
})();

const WORKER_DIRS: string[] = TOPOLOGY.deployOrder.map((dir) => `workers/${dir}`);

interface Options {
  local: boolean;
  staging: boolean;
  verbose: boolean;
  dryRun: boolean;
  ci: boolean;
}

function parseArgs(): Options {
  const args = process.argv.slice(2);

  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    console.log(`
Environment Reset Script

Wipes D1 databases and KV namespaces, then re-runs migrations.

Usage:
  node scripts/db/reset-environment.ts [options]

Options:
  --local       Reset the local development environment
  --staging     Reset the staging environment (needs \`wrangler login\`)
  --dry-run     Show what would be done without executing
  --verbose     Print every command
  --ci          Skip the confirmation prompt, and fail on any step that fails
`);
    process.exit(0);
  }

  if (args.includes('--production')) {
    console.error('❌ Production reset is not allowed.');
    process.exit(1);
  }

  return {
    local: args.includes('--local'),
    staging: args.includes('--staging'),
    verbose: args.includes('--verbose') || args.includes('-v'),
    dryRun: args.includes('--dry-run'),
    ci: args.includes('--ci'),
  };
}

function exec(command: string, options: { verbose: boolean; dryRun: boolean }): string {
  if (options.verbose) console.log(`   $ ${command}`);
  if (options.dryRun) return '[dry-run]';
  try {
    return execSync(command, {
      encoding: 'utf-8',
      maxBuffer: 50 * 1024 * 1024,
      stdio: options.verbose ? 'inherit' : 'pipe',
    });
  } catch (error) {
    if (error instanceof Error && 'stderr' in error) {
      throw new Error(`Command failed: ${command}\n${(error as { stderr: string }).stderr}`);
    }
    throw error;
  }
}

async function confirmAction(message: string, options: Options): Promise<boolean> {
  if (options.ci || options.dryRun) return true;
  const readline = await import('node:readline');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(`${message} (y/N): `, (answer) => {
      rl.close();
      resolve(['y', 'yes'].includes(answer.toLowerCase()));
    });
  });
}

function preflightChecks(options: Options): void {
  console.log('\n   Preflight checks...');
  try {
    execSync('npx wrangler --version', { encoding: 'utf-8', stdio: 'pipe' });
  } catch {
    throw new Error('wrangler is not available. Run: pnpm install');
  }
  if (options.staging && !options.dryRun) {
    try {
      execSync('npx wrangler whoami', { encoding: 'utf-8', stdio: 'pipe' });
    } catch {
      throw new Error('Not authenticated with Cloudflare. Run: npx wrangler login');
    }
  }
  for (const [name, config] of Object.entries(DATABASES)) {
    if (!existsSync(join(ROOT, config.workerPath, 'migrations'))) {
      throw new Error(`${name}: no migrations directory in ${config.workerPath}`);
    }
  }
  console.log('      All preflight checks passed');
}

function resetLocalEnvironment(options: Options): void {
  console.log('\n🗑️  Resetting local environment...');

  for (const workerDir of WORKER_DIRS) {
    const statePath = join(ROOT, workerDir, '.wrangler', 'state');
    if (!existsSync(statePath)) continue;
    if (options.dryRun) {
      console.log(`      [dry-run] Would clear ${workerDir}/.wrangler/state`);
      continue;
    }
    rmSync(statePath, { recursive: true, force: true });
    console.log(`      ✅ Cleared ${workerDir}/.wrangler/state`);
  }

  // The stamps went with `.wrangler/state`, so this migrates every database from scratch.
  const migrateCmd = 'node scripts/db/migrate-local.mjs';
  if (options.dryRun) {
    console.log(`      [dry-run] Would run: ${migrateCmd}`);
    return;
  }
  try {
    exec(migrateCmd, { ...options, verbose: true });
    exec(`${migrateCmd} --verify`, { verbose: true, dryRun: false });
  } catch {
    // The state is already gone, so a failure leaves empty databases rather than reset ones.
    console.error(`      ❌ Migration failed: ${migrateCmd}`);
    console.error('         The databases were already wiped, so they are now empty.');
    process.exit(1);
  }
  console.log('\n   ✨ Local environment reset complete!');
}

function clearKv(binding: string, config: string, options: Options): void {
  const target = `--binding ${binding} --env staging --config ${config} --remote`;
  if (options.dryRun) {
    console.log(`      [dry-run] Would clear ${binding}`);
    return;
  }
  let keys: Array<{ name: string }>;
  try {
    keys = JSON.parse(
      execSync(`npx wrangler kv key list ${target}`, {
        encoding: 'utf-8',
        maxBuffer: 50 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    );
  } catch (error) {
    console.error(`      ❌ ${binding}: cannot list its keys`);
    if (options.verbose) console.error(error);
    if (options.ci) process.exit(1);
    return;
  }
  for (const key of keys) {
    try {
      execSync(`npx wrangler kv key delete ${JSON.stringify(key.name)} ${target}`, {
        stdio: 'pipe',
      });
    } catch {
      // Deleted since the listing.
    }
  }
  console.log(`      ✅ ${binding}: cleared ${keys.length} key(s)`);
}

/** Every user table in a staging database, from its own catalogue. */
function stagingTables(config: DatabaseConfig): string[] {
  const query =
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'";
  const out = execSync(
    `npx wrangler d1 execute ${config.staging} --remote --env staging --json --command "${query}"`,
    { cwd: join(ROOT, config.workerPath), encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  const [first] = JSON.parse(out) as Array<{ results: Array<{ name: string }> }>;
  return (first?.results ?? []).map((row) => row.name);
}

function resetDatabase(name: string, config: DatabaseConfig, options: Options): void {
  if (options.dryRun) {
    console.log(`      [dry-run] Would drop ${name}'s tables and re-apply its migrations`);
    return;
  }
  const d1 = `cd ${config.workerPath} && npx wrangler d1 execute ${config.staging} --remote --env staging`;
  try {
    if (config.dropScript) {
      exec(`${d1} --file=${join(ROOT, config.dropScript)}`, options);
    } else {
      const drops = stagingTables(config).map((t) => `DROP TABLE IF EXISTS "${t}";`);
      if (drops.length > 0) exec(`${d1} --command ${JSON.stringify(drops.join(' '))}`, options);
    }
    exec(
      `cd ${config.workerPath} && npx wrangler d1 migrations apply ${config.staging} --remote --env staging`,
      options
    );
    console.log(`      ✅ ${name}: reset`);
  } catch (error) {
    console.error(`      ❌ ${name}: reset failed`);
    if (options.verbose) console.error(error);
    if (options.ci) process.exit(1);
  }
}

async function resetStagingEnvironment(options: Options): Promise<void> {
  console.log('\n🌐 Resetting staging environment...');
  const confirmed = await confirmAction(
    '\n⚠️  This will DELETE ALL DATA in staging. Are you sure?',
    options
  );
  if (!confirmed) {
    console.log('   Aborted.');
    process.exit(0);
  }

  console.log('\n   🗄️  Clearing KV namespaces...');
  for (const { binding, config } of STAGING_KV) clearKv(binding, config, options);

  console.log('\n   🗃️  Resetting D1 databases...');
  for (const [name, config] of Object.entries(DATABASES)) resetDatabase(name, config, options);

  console.log('\n   ✨ Staging environment reset complete!');
}

async function main(): Promise<void> {
  const options = parseArgs();
  process.chdir(ROOT);

  if (options.local === options.staging) {
    console.error('❌ Specify exactly one of --local or --staging');
    process.exit(1);
  }
  if (options.dryRun) console.log('📋 Dry run: no changes will be made');

  preflightChecks(options);
  if (options.local) resetLocalEnvironment(options);
  else await resetStagingEnvironment(options);

  if (options.local && !options.dryRun) console.log('💡 Run `pnpm run dev` to start the stack');
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
