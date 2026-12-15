// One ESLint process per workspace, and one for the files no workspace owns. Memory peaks at the
// largest unit, see
// docs/eslint-configuration.md#the-heap-ceiling-and-why-lint-runs-one-workspace-per-process
// `scripts/dev/lint-workspaces.mjs` spawns the processes; this file is the pure half.
import { workspaceRoots } from './workspace-roots.mjs';

/** The unit for everything no workspace owns: `eslint.config.js`, harness plugins. */
export const ROOT_UNIT = '.';

// One cache for every unit, and for lint-staged: an entry is keyed by file content.
const CACHE_ARGS = [
  '--cache',
  '--cache-location',
  'node_modules/.cache/eslint/',
  '--cache-strategy',
  'content',
];

const inside = (outer, dir) =>
  dir !== outer && (outer === ROOT_UNIT || dir.startsWith(`${outer}/`));

/**
 * Units for `roots`, each ignoring its nested workspaces, so the units partition the tree.
 *
 * @param {string[]} roots repo-relative workspace directories
 * @returns {{ dir: string, ignore: string[] }[]} the root unit, then one per workspace
 */
export function unitsFor(roots) {
  const dirs = [...roots].sort();
  return [ROOT_UNIT, ...dirs].map((dir) => ({
    dir,
    ignore: dirs.filter((other) => inside(dir, other)).map((other) => `${other}/**`),
  }));
}

export function lintUnits(root) {
  return unitsFor(workspaceRoots(root));
}

export function claims(unit, file) {
  if (unit.dir !== ROOT_UNIT && !file.startsWith(`${unit.dir}/`)) return false;
  return !unit.ignore.some((glob) => file.startsWith(glob.slice(0, -'**'.length)));
}

/** ESLint's argv for one unit, run from the repo root. An empty workspace is clean, not fatal. */
export function eslintArgv(unit, { fix = false, cache = true } = {}) {
  return [
    unit.dir,
    ...unit.ignore.flatMap((glob) => ['--ignore-pattern', glob]),
    '--no-error-on-unmatched-pattern',
    ...(cache ? CACHE_ARGS : []),
    ...(fix ? ['--fix'] : []),
  ];
}

const USAGE = 'usage: pnpm run lint [-- --fix] [--no-cache] [--workspace <dir>]...';

/** The runner's own arguments; anything else is refused, since a file would reach every unit. */
export function parseArgs(argv) {
  const options = { fix: false, cache: true, workspaces: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue;
    if (arg === '--fix') options.fix = true;
    else if (arg === '--no-cache') options.cache = false;
    else if (arg === '--workspace' || arg.startsWith('--workspace=')) {
      const dir = arg === '--workspace' ? argv[(i += 1)] : arg.slice('--workspace='.length);
      if (!dir || dir.startsWith('-')) throw new Error(`--workspace needs a directory\n${USAGE}`);
      options.workspaces.push(dir);
    } else {
      throw new Error(
        `unknown argument \`${arg}\`. To lint files, run \`pnpm exec eslint <file>...\`.\n${USAGE}`
      );
    }
  }
  return options;
}

const normalise = (dir) => dir.replace(/^\.\//, '').replace(/\/+$/, '') || ROOT_UNIT;

export function selectUnits(units, names) {
  if (names.length === 0) return units;
  const wanted = new Set(names.map(normalise));
  for (const name of wanted) {
    if (!units.some((unit) => unit.dir === name)) {
      const known = units.map((unit) => unit.dir).join(', ');
      throw new Error(`\`${name}\` is not a workspace. The units are: ${known}`);
    }
  }
  return units.filter((unit) => wanted.has(unit.dir));
}

/**
 * 134 and 137 are SIGABRT and SIGKILL: V8 aborts at its heap ceiling, or a cgroup kills it.
 *
 * @returns {'clean' | 'findings' | 'error' | 'died'}
 */
export function outcomeOf({ code, signal }) {
  if (signal || code === 134 || code === 137) return 'died';
  if (code === 0) return 'clean';
  return code === 1 ? 'findings' : 'error';
}

export function exitCodeFor(results) {
  const outcomes = results.map(outcomeOf);
  if (outcomes.some((o) => o === 'died' || o === 'error')) return 2;
  return outcomes.includes('findings') ? 1 : 0;
}

/**
 * Runs the units in sequence: one failing unit does not stop the next.
 *
 * @param {{ dir: string, ignore: string[] }[]} units
 * @param {(unit: object) => Promise<object>} run resolves to `{ code, signal, wallMs, maxRssKb }`
 * @param {{ report?: (result: object) => void, stopped?: () => boolean }} [hooks]
 */
export async function runUnits(units, run, { report = () => {}, stopped = () => false } = {}) {
  const results = [];
  for (const unit of units) {
    if (stopped()) break;
    const result = { unit: unit.dir, ...(await run(unit)) };
    results.push(result);
    report(result);
  }
  return results;
}

export function hwmKb(status) {
  const match = /^VmHWM:\s+(\d+) kB$/m.exec(status);
  return match ? Number(match[1]) : null;
}

const seconds = (ms) => (ms / 1000).toFixed(1);

export function recordLine({ unit, code, signal, wallMs, maxRssKb }) {
  const peak = maxRssKb ?? 'na';
  return `lint-unit ${unit} wall_s=${seconds(wallMs)} maxrss_kb=${peak} exit=${signal ?? code}`;
}

export function summaryLines(results) {
  const outcomes = results.map(outcomeOf);
  const count = (...wanted) => outcomes.filter((o) => wanted.includes(o)).length;
  const total = results.reduce((sum, r) => sum + r.wallMs, 0);
  const largest = results
    .filter((r) => r.maxRssKb !== null)
    .reduce((top, r) => (top === null || r.maxRssKb > top.maxRssKb ? r : top), null);
  const peak = largest ? `, peak ${Math.round(largest.maxRssKb / 1024)} MiB (${largest.unit})` : '';
  const units = `${results.length} unit${results.length === 1 ? '' : 's'}`;
  const lines = [
    `lint: ${units} in ${seconds(total)} s${peak}; ` +
      `${count('findings')} with findings, ${count('died', 'error')} died or failed to run`,
  ];
  results.forEach((r, i) => {
    if (outcomes[i] === 'died') {
      lines.push(
        `lint: ${r.unit} died (${r.signal ?? `exit ${r.code}`}), most likely out of memory. ` +
          'Its heap ceiling is NODE_OPTIONS in the `lint` script.'
      );
    } else if (outcomes[i] === 'error') {
      lines.push(`lint: ${r.unit} did not run to a verdict (ESLint exit ${r.code}).`);
    }
  });
  return lines;
}
