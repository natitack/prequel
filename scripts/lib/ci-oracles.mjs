import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';

// The root scripts that `ci.yml`'s static-analysis job runs, from one committed list.
// The list is the gate: a workflow step that runs `pnpm run oracles:run` runs every name in it.

export const ORACLES_FILE = '.github/ci-oracles.json';

export const ORACLES_SCRIPT = 'oracles:run';

const SCRIPT_NAME = /^[A-Za-z0-9:_-]+$/;

/** The root script names, in run order. Throws on a shape nothing could run. */
export function parseOracles(text) {
  const { scripts } = JSON.parse(text);
  if (!Array.isArray(scripts) || scripts.length === 0) {
    throw new Error(`${ORACLES_FILE}: "scripts" must be a non-empty array`);
  }
  for (const name of scripts) {
    if (typeof name !== 'string' || !SCRIPT_NAME.test(name)) {
      throw new Error(`${ORACLES_FILE}: ${JSON.stringify(name)} is not a root script name`);
    }
  }
  const twice = scripts.find((name, i) => scripts.indexOf(name) !== i);
  if (twice !== undefined) throw new Error(`${ORACLES_FILE}: ${twice} is listed twice`);
  return scripts;
}

/** The list of the tree at `root`; empty where the tree has none. */
export function loadOraclesIfAny(root) {
  const file = join(root, ORACLES_FILE);
  return existsSync(file) ? parseOracles(readFileSync(file, 'utf8')) : [];
}

export const oracleCommand = (name) => `pnpm run ${name}`;

/** A step body with the list's commands appended when it runs the list, else unchanged. */
export function expandOracles(run, oracles) {
  const body = String(run);
  const runsList = new RegExp(String.raw`\bpnpm run ${ORACLES_SCRIPT}(?![A-Za-z0-9:_-])`);
  if (oracles.length === 0 || !runsList.test(body)) return body;
  return [body, ...oracles.map(oracleCommand)].join('\n');
}

/** Runs each script through `exec` (its exit code) past a failure: one run reports all. */
export function runOracles(scripts, { exec, log, now = Date.now }) {
  const results = [];
  for (const name of scripts) {
    log(`::group::${oracleCommand(name)}`);
    const started = now();
    const exit = exec(name);
    const wall = ((now() - started) / 1000).toFixed(1);
    log('::endgroup::');
    log(`oracle name=${name} wall_s=${wall} exit=${exit}`);
    results.push({ name, exit });
  }
  const failed = results.filter((r) => r.exit !== 0).map((r) => r.name);
  for (const name of failed) log(`::error::${oracleCommand(name)} failed`);
  log(`oracles ran=${results.length} failed=${failed.length}`);
  return { results, failed };
}

/** A root script's command in `sh`, its bin on `PATH`: `pnpm run` without pnpm's start. */
export function scriptRunner(root, { spawn = spawnSync, env = process.env, log = () => {} } = {}) {
  const { scripts = {} } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const PATH = `${join(root, 'node_modules', '.bin')}${delimiter}${env.PATH ?? ''}`;
  return (name) => {
    const command = scripts[name];
    if (typeof command !== 'string' || command === '') {
      log(`::error::package.json has no \`${name}\` script`);
      return 1;
    }
    const run = spawn(command, { cwd: root, stdio: 'inherit', shell: true, env: { ...env, PATH } });
    return run.status ?? 1;
  };
}

export function selectOracles(scripts, only) {
  if (only === undefined) return scripts;
  if (!scripts.includes(only)) throw new Error(`${only} is not in ${ORACLES_FILE}`);
  return [only];
}
