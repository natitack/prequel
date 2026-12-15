#!/usr/bin/env node
/**
 * Every Actions job that runs on a runner declares `timeout-minutes`: GitHub's default is six
 * hours, and a job past its budget reports `cancelled` with no failing step. A job that calls a
 * reusable workflow is exempt, since GitHub ignores the key there and the callee's jobs bound it.
 * Rule B1: docs/oracles.md#workflow-timeouts
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { allWorkflows } from '../lib/workflow-jobs.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const asJson = process.argv.includes('--json');

const problems = [];
const workflows = allWorkflows(ROOT);
let checked = 0;
let exempt = 0;

for (const wf of workflows) {
  for (const job of wf.jobs) {
    if (job.delegates) {
      exempt++;
      continue;
    }
    checked++;
    if (job.bounded) continue;
    problems.push({
      file: wf.path,
      line: job.line,
      rule: 'B1',
      message:
        `Job '${job.id}' has no timeout-minutes. Add one a little above its usual run time, so a ` +
        'hung job fails in minutes rather than after GitHub’s six-hour default.',
    });
  }
}

if (asJson) {
  console.log(JSON.stringify({ problems, checked, exempt }, null, 2));
  process.exit(problems.length > 0 ? 1 : 0);
}

if (problems.length > 0) {
  for (const p of problems) {
    console.error(`::error file=${p.file},line=${p.line}::[${p.rule}] ${p.message}`);
  }
  console.error(`\n${problems.length} workflow budget problem(s).`);
  process.exit(1);
}

console.log(
  `All ${checked} runner job(s) across ${workflows.length} workflow(s) declare timeout-minutes ` +
    `(${exempt} reusable-workflow call(s) exempt - their budget lives in the callee).`
);
