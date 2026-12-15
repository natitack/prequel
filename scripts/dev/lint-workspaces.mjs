#!/usr/bin/env node
// `pnpm run lint`: ESLint over each workspace, one process per workspace. The units
// and exit code are in scripts/lib/lint-units.mjs; this file samples each unit's peak memory.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  eslintArgv,
  exitCodeFor,
  hwmKb,
  lintUnits,
  parseArgs,
  recordLine,
  runUnits,
  selectUnits,
  summaryLines,
} from '../lib/lint-units.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const ESLINT = join(ROOT, 'node_modules/eslint/bin/eslint.js');
const SAMPLE_MS = 100;

// `VmHWM` only rises, so the last sample is the peak to within one interval.
function peakKb(pid) {
  try {
    return hwmKb(readFileSync(`/proc/${pid}/status`, 'utf8'));
  } catch {
    return null;
  }
}

/** One process to its exit, with its peak memory sampled from /proc. */
function runProcess(argv, what) {
  return new Promise((resolve) => {
    const started = performance.now();
    let maxRssKb = null;
    const child = spawn(process.execPath, argv, { cwd: ROOT, stdio: 'inherit' });
    const sample = () => {
      const kb = peakKb(child.pid);
      if (kb !== null && kb > (maxRssKb ?? 0)) maxRssKb = kb;
    };
    const timer = setInterval(sample, SAMPLE_MS);
    const done = (code, signal) => {
      clearInterval(timer);
      resolve({ code, signal, wallMs: performance.now() - started, maxRssKb });
    };
    child.on('error', (err) => {
      process.stderr.write(`lint: could not start ${what}: ${err.message}\n`);
      done(2, null);
    });
    child.on('exit', done);
  });
}

/** One unit's ESLint run. */
function runUnit(unit, options) {
  return runProcess([ESLINT, ...eslintArgv(unit, options)], `ESLint for ${unit.dir}`);
}

async function main(argv) {
  let options;
  let units;
  try {
    options = parseArgs(argv);
    units = selectUnits(lintUnits(ROOT), options.workspaces);
  } catch (err) {
    process.stderr.write(`lint: ${err.message}\n`);
    return 2;
  }
  // An interrupt reaches the running unit too; this only stops the next one starting.
  let interrupted = false;
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => (interrupted = true));

  const results = await runUnits(units, (unit) => runUnit(unit, options), {
    report: (result) => process.stdout.write(`${recordLine(result)}\n`),
    stopped: () => interrupted,
  });
  process.stdout.write(`${summaryLines(results).join('\n')}\n`);
  return interrupted ? 130 : exitCodeFor(results);
}

process.exitCode = await main(process.argv.slice(2));
