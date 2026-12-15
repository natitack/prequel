#!/usr/bin/env node
/**
 * The required check must be producible. GitHub matches the displayed check-run name, so a rename
 * or a path filter on the reporting workflow leaves PRs waiting, and the gate fails open.
 */

/**
 * Text-scanned and offline, so a hard gate in CI and pre-push; `yq` is no stable runner contract.
 * Keys sit at columns 0, 2 and 4: top-level, `on:`/`jobs:` children, and their properties.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const WORKFLOW_DIR = '.github/workflows';
const RULESET_FILE = '.github/rulesets/main.json';

/** Every `context` string the committed ruleset marks as required. */
function requiredContexts() {
  const ruleset = JSON.parse(readFileSync(RULESET_FILE, 'utf8'));
  const rule = (ruleset.rules ?? []).find((r) => r.type === 'required_status_checks');
  return (rule?.parameters?.required_status_checks ?? []).map((c) => c.context);
}

function unquote(value) {
  const trimmed = value.trim();
  const quoted = /^(['"])(.*)\1$/.exec(trimmed);
  return quoted ? quoted[2] : trimmed;
}

/** Whether a workflow triggers on `pull_request`, is path-filtered, and names each job's check. */
function scan(source) {
  const lines = source.split('\n');
  const jobs = [];
  let section = null;
  let onTrigger = null;
  let current = null;
  const result = { onPullRequest: false, pathFilters: [], jobs };

  const finish = () => {
    if (current) jobs.push(current);
    current = null;
  };

  lines.forEach((line, i) => {
    if (!line.trim() || line.trim().startsWith('#')) return;

    const top = /^([A-Za-z_][\w-]*):/.exec(line);
    if (top) {
      finish();
      section = top[1];
      onTrigger = null;
      return;
    }

    if (section === 'on') {
      const trigger = /^ {2}([\w-]+):/.exec(line);
      if (trigger) {
        onTrigger = trigger[1];
        if (onTrigger === 'pull_request') result.onPullRequest = true;
        return;
      }
      // `paths:` only matters under a trigger that gates a PR check run.
      const filter = /^ {4}(paths|paths-ignore):/.exec(line);
      if (filter && (onTrigger === 'pull_request' || onTrigger === 'push')) {
        result.pathFilters.push({ trigger: onTrigger, key: filter[1], line: i + 1 });
      }
      return;
    }

    if (section !== 'jobs') return;

    const jobStart = /^ {2}([\w-]+):\s*$/.exec(line);
    if (jobStart) {
      finish();
      current = { id: jobStart[1], name: null, line: i + 1 };
      return;
    }
    if (!current) return;

    const name = /^ {4}name:(.*)$/.exec(line);
    if (name && current.name === null) current.name = unquote(name[1]);
  });

  finish();
  for (const job of jobs) job.checkName = job.name ?? job.id;
  return result;
}

const contexts = requiredContexts();
if (contexts.length === 0) {
  console.error(`❌ ${RULESET_FILE} declares no required_status_checks.`);
  console.error('   Either the merge gate was removed, or this oracle is reading the wrong file.');
  process.exit(1);
}

const workflows = readdirSync(WORKFLOW_DIR)
  .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
  .sort()
  .map((file) => ({ file, ...scan(readFileSync(join(WORKFLOW_DIR, file), 'utf8')) }));

const prWorkflows = workflows.filter((w) => w.onPullRequest);
let failures = 0;

for (const context of contexts) {
  const providers = prWorkflows.flatMap((w) =>
    w.jobs.filter((j) => j.checkName === context).map((j) => ({ w, j }))
  );

  if (providers.length === 0) {
    failures++;
    console.error(`❌ Required check "${context}" is not produced by any pull_request workflow.`);
    console.error(`   ${RULESET_FILE} requires it, so every PR will sit at`);
    console.error('   "Expected — waiting for status" and can never be merged.');
    const candidates = prWorkflows.flatMap((w) =>
      w.jobs.map((j) => `${w.file}:${j.line} ${j.id} → "${j.checkName}"`)
    );
    console.error('\n   Jobs that DO report a check on pull_request:');
    for (const c of candidates) console.error(`     ${c}`);
    console.error(
      `\n   Fix: restore a job whose \`name:\` is exactly "${context}", or update ${RULESET_FILE}`
    );
    console.error('   and apply it with `pnpm run repo:protect`. Both must agree.\n');
    continue;
  }

  for (const { w, j } of providers) {
    if (w.pathFilters.length === 0) continue;
    failures++;
    console.error(
      `❌ ${w.file} reports the required check "${context}" (job ${j.id}, line ${j.line})`
    );
    console.error('   but its `on:` block is path-filtered:');
    for (const f of w.pathFilters) {
      console.error(`     ${w.file}:${f.line}  ${f.trigger}.${f.key}`);
    }
    console.error('   A PR that touches none of those paths produces no check run at all, so the');
    console.error('   required check is never reported and the PR is permanently unmergeable.\n');
  }
}

if (failures > 0) {
  console.error(`Found ${failures} problem(s) with the merge gate's required check.`);
  process.exit(1);
}

const summary = contexts
  .map((c) => {
    const w = prWorkflows.find((wf) => wf.jobs.some((j) => j.checkName === c));
    return `"${c}" ← ${w.file}`;
  })
  .join(', ');
console.log(`✅ Required check(s) reported by an unfiltered pull_request job: ${summary}`);
