#!/usr/bin/env node
// Every workspace's test suite is run by exactly one unit of ci.yml: one job, or one entry of a
// job's matrix. A suite claimed by none is silently untested; one claimed twice runs for nothing.
//
// A claim is a `pnpm run <root script>` in a step's `run:`, with `${{ matrix.<key> }}` expanded
// once per matrix entry. Root scripts are followed through `pnpm run` chains to the commands they
// end in: `pnpm --filter <name> run <task>` claims that workspace's suite, and
// `turbo run <task> --filter='./workers/*'` claims every worker's (less any `--filter='!<name>'`).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';
import { REPO_ROOT } from '../lib/repo-root.mjs';
import { hasTestFiles, workspaceRoots } from '../lib/workspace-roots.mjs';

export const CI = '.github/workflows/ci.yml';
export const COVERAGE_TASKS = ['test:coverage', 'test:react:coverage'];
export const PLAIN_TASK = 'test';

/** Every suite CI owes a run, as `{ name, dir, task }`: a coverage task, or a `test` with files. */
export function testSuites(root) {
  const suites = [];
  for (const dir of workspaceRoots(root)) {
    const manifest = join(root, dir, 'package.json');
    if (!existsSync(manifest)) continue;
    const pkg = JSON.parse(readFileSync(manifest, 'utf8'));
    const coverage = COVERAGE_TASKS.filter((task) => pkg.scripts?.[task]);
    for (const task of coverage) suites.push({ name: pkg.name, dir, task });
    if (coverage.length === 0 && pkg.scripts?.[PLAIN_TASK] && hasTestFiles(dir, root)) {
      suites.push({ name: pkg.name, dir, task: PLAIN_TASK });
    }
  }
  return suites;
}

/** The matrix entries of a job, each a `{ key: value }` map; one empty entry without a matrix. */
export function matrixEntries(job) {
  const matrix = job?.strategy?.matrix;
  if (!matrix || typeof matrix !== 'object') return [{}];
  let entries = [{}];
  for (const [key, values] of Object.entries(matrix)) {
    if (key === 'include' || key === 'exclude' || !Array.isArray(values)) continue;
    entries = entries.flatMap((entry) => values.map((value) => ({ ...entry, [key]: value })));
  }
  for (const extra of Array.isArray(matrix.include) ? matrix.include : []) {
    entries.push({ ...extra });
  }
  const nonEmpty = entries.filter((e) => Object.keys(e).length > 0);
  return nonEmpty.length > 0 ? nonEmpty : [{}];
}

/** A step body with every `${{ matrix.<key> }}` replaced by that entry's value. */
export function expandMatrix(run, entry) {
  return String(run).replace(/\$\{\{\s*matrix\.([\w-]+)\s*\}\}/g, (whole, key) =>
    Object.hasOwn(entry, key) ? String(entry[key]) : whole
  );
}

const ROOT_SCRIPT = /\bpnpm (?:-w )?run ([A-Za-z0-9:_-]+)/g;
const FILTERED = /\bpnpm --filter[= ]([@\w./-]+) run ([\w:-]+)(?![\w:-])/g;
const TURBO = /\bturbo run ([\w:-]+)((?:\s+--[\w-]+(?:[= ]\S+)?)*)/g;

/** Does a turbo `--filter` value select this suite's workspace? */
function selects(filter, suite) {
  if (filter === suite.name) return true;
  const glob = filter.replace(/^\.\//, '');
  return glob.endsWith('/*') && suite.dir.startsWith(glob.slice(0, -1));
}

/** The workspace suites one shell command runs, following root `pnpm run` aliases. */
export function suitesRunBy(command, scripts, suites, seen = new Set()) {
  const claimed = new Set();
  const text = String(command);

  for (const [, name, task] of text.matchAll(FILTERED)) {
    for (const s of suites) if (s.name === name && s.task === task) claimed.add(s);
  }

  for (const [, task, flags] of text.matchAll(TURBO)) {
    const filters = [...flags.matchAll(/--filter[= ]'?([^'\s]+)'?/g)].map((f) => f[1]);
    const excluded = filters.filter((f) => f.startsWith('!')).map((f) => f.slice(1));
    const included = filters.filter((f) => !f.startsWith('!'));
    for (const s of suites) {
      if (s.task === task && !excluded.includes(s.name) && included.some((f) => selects(f, s))) {
        claimed.add(s);
      }
    }
  }

  for (const [, name] of text.matchAll(ROOT_SCRIPT)) {
    if (seen.has(name) || typeof scripts[name] !== 'string') continue;
    for (const s of suitesRunBy(scripts[name], scripts, suites, new Set([...seen, name]))) {
      claimed.add(s);
    }
  }
  return claimed;
}

const describeEntry = (entry) =>
  Object.values(entry)
    .map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v)))
    .join(', ');

/** Every unit of the workflow (a job, or one matrix entry of it) and the suites its steps run. */
export function claimsOf(workflow, scripts, suites) {
  const units = [];
  for (const [id, job] of Object.entries(workflow?.jobs ?? {})) {
    const steps = Array.isArray(job?.steps) ? job.steps : [];
    for (const entry of matrixEntries(job)) {
      const label = Object.keys(entry).length > 0 ? `${id} (${describeEntry(entry)})` : id;
      const claimed = new Set();
      for (const step of steps) {
        if (typeof step?.run !== 'string') continue;
        for (const s of suitesRunBy(expandMatrix(step.run, entry), scripts, suites)) claimed.add(s);
      }
      units.push({ unit: label, suites: claimed });
    }
  }
  return units;
}

/** The problems with a workflow's claims on the suites: unclaimed, or claimed twice. */
export function splitProblems(workflow, scripts, suites) {
  const units = claimsOf(workflow, scripts, suites);
  const problems = [];
  for (const suite of suites) {
    const owners = units.filter((u) => u.suites.has(suite)).map((u) => u.unit);
    if (owners.length === 0) {
      problems.push(
        `${suite.name} declares '${suite.task}' but no ${CI} job runs it. Add it to the test ` +
          `matrix (or a step that runs it), or the suite silently stops gating.`
      );
    } else if (owners.length > 1) {
      problems.push(
        `${suite.name}'s '${suite.task}' is run by ${owners.length} units of ${CI} ` +
          `(${owners.join('; ')}). Each suite runs exactly once.`
      );
    }
  }
  return problems;
}

/** The oracle over the tree at `root`; returns the exit code. */
export function main(root, { log = console.log, error = console.error } = {}) {
  const ciFile = join(root, CI);
  if (!existsSync(ciFile)) {
    error(`::error::${CI} is missing, so no suite is claimed.`);
    return 1;
  }
  const workflow = parse(readFileSync(ciFile, 'utf8'));
  const scripts = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts ?? {};
  const suites = testSuites(root);
  if (suites.length === 0) {
    error('::error::found no workspace test suite at all; the derivation stopped matching.');
    return 2;
  }
  const problems = splitProblems(workflow, scripts, suites);
  if (problems.length > 0) {
    for (const p of problems) error(`::error file=${CI}::${p}`);
    error(`\n✗ ${problems.length} problem(s) in the ${CI} test split.`);
    return 1;
  }
  log(`✓ All ${suites.length} workspace test suite(s) run in exactly one unit of ${CI}.`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(REPO_ROOT);
}
