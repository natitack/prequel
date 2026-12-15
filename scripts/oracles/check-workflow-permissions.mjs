/**
 * check-workflow-permissions: does a job's `permissions:` block admit what its own steps need?
 * Rules P1-P4 and their reasons: docs/oracles.md#workflow-permissions. `permissions: {}` sets every
 * scope to `none`, so a tokenless checkout of a private repository reads as a 404.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { modulesRunBy } from '../lib/node-steps.mjs';
import { WORKFLOW_DIR, jobsIn, stripComments, workflowPermissions } from '../lib/workflow-jobs.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const asJson = process.argv.includes('--json');

const DEFAULT_TOKEN = /^\$\{\{\s*(github\.token|secrets\.GITHUB_TOKEN)\s*\}\}$/;
/** `<anything> || github.token`, closing the expression: the default token as the last resort. */
const FALLBACK_TO_DEFAULT = /\|\|\s*(?:github\.token|secrets\.GITHUB_TOKEN)\s*\}\}\s*$/;

// P2: the mutating `issues.*` namespace and `reactions.*` writes. Reads are out of scope.
const ISSUES_MUTATIONS =
  /\.rest\.issues\.(addLabels|setLabels|removeLabel|removeAllLabels|createLabel|deleteLabel|updateLabel|createComment|updateComment|deleteComment|create|update|lock|unlock)\s*\(/;
const REACTIONS_WRITES = /\.rest\.reactions\.(create|delete)\w*\s*\(/;
// P2a: dispatch and run mutation.
const ACTIONS_WRITES =
  /\.rest\.actions\.(createWorkflowDispatch|cancelWorkflowRun|reRunWorkflow\w*|deleteWorkflowRun\w*|deleteArtifact)\s*\(/;
// P2b: reads of `.rest.actions.*`, derived from the call so that new workflows are judged too.
const ACTIONS_READS = /\.rest\.actions\.(get|list|download)\w*\s*\(/;
// P3 evidence: this job creates a pull request.
const CREATES_PR_SCRIPT = /\.rest\.pulls\.create\s*\(/;
const CREATES_PR_RUN = /(^|[\s;&|(`])gh\s+pr\s+create\b/;

// P4: an enumerated noun+verb set. An unknown verb is ignored, so narrow beats wrong.
const GH_VERB_SCOPES = {
  issue: {
    write: [
      'create',
      'edit',
      'close',
      'reopen',
      'comment',
      'delete',
      'pin',
      'unpin',
      'lock',
      'unlock',
      'transfer',
      'develop',
    ],
    read: ['list', 'view', 'status'],
    scope: 'issues',
  },
  label: {
    write: ['create', 'edit', 'delete', 'clone'],
    read: ['list'],
    scope: 'issues',
  },
  pr: {
    write: [
      'create',
      'edit',
      'merge',
      'close',
      'reopen',
      'comment',
      'review',
      'ready',
      'lock',
      'unlock',
      'update-branch',
    ],
    read: ['view', 'list', 'diff', 'checks', 'status'],
    scope: 'pull-requests',
  },
  run: {
    write: ['cancel', 'rerun', 'delete'],
    read: ['list', 'view', 'download', 'watch'],
    scope: 'actions',
  },
};

/** Steps per job, with the fields the rules read. Column contract as in workflow-jobs.mjs. */
function parseSteps(source) {
  const lines = source.split('\n');
  const workflowEnv = {};
  const jobs = new Map();
  let topLevel = null;
  let jobId = null;
  let jobSection = null; // the current col-4 key inside a job
  let step = null;
  let stepSection = null; // 'with' | 'env' | null
  let scalar = null; // { target: 'run'|'script', indent: number }

  const kvOf = (line) => /^\s*([\w-]+):\s*(.*?)\s*$/.exec(line);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) {
      if (scalar) step[scalar.target] += '\n';
      continue;
    }
    const ind = line.length - line.trimStart().length;

    if (scalar) {
      if (ind > scalar.indent) {
        step[scalar.target] += line + '\n';
        continue;
      }
      scalar = null;
    }

    const top = /^([A-Za-z_][\w-]*):/.exec(line);
    if (top) {
      topLevel = top[1];
      jobId = null;
      step = null;
      continue;
    }

    if (topLevel === 'env' && ind === 2) {
      const kv = kvOf(line);
      if (kv) workflowEnv[kv[1]] = kv[2];
      continue;
    }

    if (topLevel !== 'jobs') continue;

    if (ind === 2) {
      const j = /^ {2}([\w-]+):\s*$/.exec(line);
      if (j) {
        jobId = j[1];
        jobs.set(jobId, { env: {}, steps: [] });
        jobSection = null;
        step = null;
      }
      continue;
    }
    if (!jobId) continue;

    if (ind === 4) {
      const kv = kvOf(line);
      jobSection = kv ? kv[1] : null;
      step = null;
      continue;
    }

    if (jobSection === 'env' && ind === 6) {
      const kv = kvOf(line);
      if (kv) jobs.get(jobId).env[kv[1]] = kv[2];
      continue;
    }

    if (jobSection !== 'steps') continue;

    if (ind === 6 && line.trimStart().startsWith('- ')) {
      step = {
        line: i + 1,
        name: null,
        id: null,
        uses: null,
        usesLine: null,
        with: {},
        env: {},
        run: '',
        script: '',
      };
      jobs.get(jobId).steps.push(step);
      stepSection = null;
      const first = /^ {6}- ([\w-]+):\s*(.*?)\s*$/.exec(line);
      if (first) assignStepKey(step, first[1], first[2], i, lines, 8);
      continue;
    }
    if (!step) continue;

    if (ind === 8) {
      const kv = kvOf(line);
      if (!kv) continue;
      stepSection = null;
      if (kv[1] === 'with') stepSection = 'with';
      else if (kv[1] === 'env') stepSection = 'env';
      else assignStepKey(step, kv[1], kv[2], i, lines, 8);
      continue;
    }

    if (ind === 10 && stepSection) {
      const kv = kvOf(line);
      if (!kv) continue;
      if (stepSection === 'env') {
        step.env[kv[1]] = kv[2];
      } else if (kv[1] === 'script' && /^[|>]/.test(kv[2])) {
        scalar = { target: 'script', indent: 10 };
      } else {
        step.with[kv[1]] = kv[2];
      }
      continue;
    }
  }

  function assignStepKey(s, key, value, i, all, indent) {
    if (key === 'name') s.name = value.replace(/^['"]|['"]$/g, '');
    else if (key === 'id') s.id = value;
    else if (key === 'uses') {
      s.uses = value;
      s.usesLine = i + 1;
    } else if (key === 'run') {
      if (/^[|>]/.test(value)) scalar = { target: 'run', indent };
      else s.run += value + '\n';
    }
  }

  return { workflowEnv, jobs };
}

/** Does an effective block grant `scope` at `level` ('read'|'write')? */
function grants(perms, scope, level) {
  if (perms === 'write-all') return true;
  if (perms === 'read-all') return level === 'read';
  if (typeof perms !== 'object' || perms === null) return false;
  const have = perms[scope];
  if (level === 'read') return have === 'read' || have === 'write';
  return have === 'write';
}

/** Whether a step runs on the default `GITHUB_TOKEN`, including a fallback to it. */
function usesDefaultToken(step) {
  const explicit = step.with['token'] ?? step.with['github-token'];
  if (explicit === undefined) return true;
  return DEFAULT_TOKEN.test(explicit) || FALLBACK_TO_DEFAULT.test(explicit);
}

/** The token a `run:` step hands its programs, from the step, the job or the workflow env. */
function runToken(step, jobEnv, workflowEnv) {
  return (
    step.env.GH_TOKEN ??
    step.env.GITHUB_TOKEN ??
    jobEnv.GH_TOKEN ??
    jobEnv.GITHUB_TOKEN ??
    workflowEnv.GH_TOKEN ??
    workflowEnv.GITHUB_TOKEN
  );
}

/**
 * The code a step runs, each with how the step reaches it: the github-script body and the
 * repository modules it imports, or the modules a `run:` body starts with `node <file>`.
 */
function codeOf(step) {
  if (step.uses?.startsWith('actions/github-script')) {
    return [
      { via: 'github-script', source: step.script },
      ...modulesRunBy(ROOT, step.script).map((m) => ({
        via: `\`${m.path}\`, which the github-script loads,`,
        source: m.source,
      })),
    ];
  }
  return modulesRunBy(ROOT, step.run).map((m) => ({
    via: `\`${m.path}\`, which the step's \`node\` loads with the default token in its env,`,
    source: m.source,
  }));
}

/** The part of `code` whose API calls run on the default token. */
function onDefaultToken(step, code, jobEnv, workflowEnv) {
  if (step.uses?.startsWith('actions/github-script')) return usesDefaultToken(step) ? code : [];
  const token = runToken(step, jobEnv, workflowEnv);
  if (token === undefined) return [];
  return DEFAULT_TOKEN.test(token) || FALLBACK_TO_DEFAULT.test(token) ? code : [];
}

/** The first source that matches `pattern`, with the call it makes, or null. */
function firstCall(sources, pattern) {
  for (const { via, source } of sources) {
    const m = pattern.exec(source);
    if (m) return { via, call: m[0].replace(/\s*\($/, '') };
  }
  return null;
}

// Out of scope, as an offline check cannot see them: the repo default when no block is set,
// a PAT under `token:`, `gh api` (its scope is in a string), `git push` (the checkout credential),
// `issues.*` reads (that namespace serves PRs too), and a shell script a `run:` body starts.

/** Requirements one job's steps impose, as `{ scope, level, ruleId, step, what }`. */
function requirementsOf(job, steps, jobEnv, workflowEnv) {
  const reqs = [];
  const codeByStep = new Map(steps.map((s) => [s, codeOf(s)]));
  // Whatever token creates the pull request, a default-token write on it needs `pull-requests`.
  const createsPr = steps.some(
    (s) =>
      codeByStep.get(s).some(({ source }) => CREATES_PR_SCRIPT.test(source)) ||
      CREATES_PR_RUN.test(s.run.replace(/\\\n\s*/g, ' '))
  );

  for (const s of steps) {
    if (s.uses?.startsWith('actions/checkout') && usesDefaultToken(s)) {
      reqs.push({
        scope: 'contents',
        level: 'read',
        ruleId: 'P1',
        step: s,
        what: 'actions/checkout with no non-default `token:` authenticates with the job token',
      });
    }

    const sources = onDefaultToken(s, codeByStep.get(s), jobEnv, workflowEnv);
    if (sources.length > 0) {
      const m = firstCall(sources, ISSUES_MUTATIONS) ?? firstCall(sources, REACTIONS_WRITES);
      if (m) {
        reqs.push({
          scope: 'issues',
          level: 'write',
          ruleId: 'P2',
          step: s,
          what: `${m.via} calls \`${m.call}\` with the default token`,
        });
        if (createsPr) {
          reqs.push({
            scope: 'pull-requests',
            level: 'write',
            ruleId: 'P3',
            step: s,
            what:
              'this job creates a pull request, and a default-token `issues.*` write whose ' +
              'target is a PR is governed by `pull-requests`, not `issues`',
          });
        }
      }
      const a = firstCall(sources, ACTIONS_WRITES);
      if (a) {
        reqs.push({
          scope: 'actions',
          level: 'write',
          ruleId: 'P2a',
          step: s,
          what: `${a.via} calls \`${a.call}\` with the default token`,
        });
      }
      const ar = firstCall(sources, ACTIONS_READS);
      if (ar) {
        reqs.push({
          scope: 'actions',
          level: 'read',
          ruleId: 'P2b',
          step: s,
          what: `${ar.via} calls \`${ar.call}\` with the default token`,
        });
      }
    }

    if (s.run) {
      const tokenValue = runToken(s, jobEnv, workflowEnv);
      if (tokenValue !== undefined && DEFAULT_TOKEN.test(tokenValue)) {
        const body = s.run.replace(/\\\n\s*/g, ' ');
        for (const m of body.matchAll(/(^|[\s;&|(`])gh\s+(issue|pr|run|label)\s+([a-z-]+)/g)) {
          const table = GH_VERB_SCOPES[m[2]];
          const verb = m[3];
          const level = table.write.includes(verb)
            ? 'write'
            : table.read.includes(verb)
              ? 'read'
              : null;
          if (!level) continue;
          reqs.push({
            scope: table.scope,
            level,
            ruleId: 'P4',
            step: s,
            what: `\`gh ${m[2]} ${verb}\` runs with GH_TOKEN bound to the default token`,
          });
        }
      }
    }
  }
  return reqs;
}

const dir = join(ROOT, WORKFLOW_DIR);
let files;
try {
  files = readdirSync(dir)
    .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
    .sort();
} catch {
  console.error(`❌ cannot run: ${WORKFLOW_DIR} is not readable from ${ROOT} — has it moved?`);
  process.exit(2);
}

const findings = [];
let judged = 0;
let skippedNoBlock = 0;
let skippedDelegating = 0;

for (const file of files) {
  const path = join(WORKFLOW_DIR, file);
  const source = stripComments(readFileSync(join(ROOT, path), 'utf8'));
  const wfPerms = workflowPermissions(source);
  const { workflowEnv, jobs: stepMap } = parseSteps(source);

  for (const job of jobsIn(source)) {
    if (job.delegates) {
      skippedDelegating++;
      continue;
    }
    const effective =
      job.permissions !== null
        ? { value: job.permissions, line: job.permissionsLine, kind: 'job' }
        : wfPerms !== null
          ? { value: wfPerms.value, line: wfPerms.line, kind: 'workflow' }
          : null;
    if (effective === null) {
      skippedNoBlock++;
      continue;
    }
    judged++;

    const detail = stepMap.get(job.id) ?? { env: {}, steps: [] };
    const reqs = requirementsOf(job, detail.steps, detail.env, workflowEnv);

    // One finding per missing scope, at the strongest level any step needs.
    const needed = new Map();
    for (const r of reqs) {
      const cur = needed.get(r.scope);
      if (!cur || (cur.level === 'read' && r.level === 'write')) needed.set(r.scope, r);
    }
    for (const [scope, r] of needed) {
      if (grants(effective.value, scope, r.level)) continue;
      const where =
        effective.kind === 'job'
          ? `the job-level permissions block (line ${effective.line})`
          : `the workflow-level permissions block (line ${effective.line}) — and note a new ` +
            `job-level block would REPLACE it, zeroing every scope not named, so widen it here ` +
            `or restate every scope the job needs`;
      findings.push({
        file: path,
        line: effective.line,
        job: job.id,
        ruleId: r.ruleId,
        stepLine: r.step.line,
        stepName: r.step.name ?? r.step.uses ?? '(unnamed step)',
        missing: `${scope}: ${r.level}`,
        blockKind: effective.kind,
        message:
          `[${r.ruleId}] job \`${job.id}\` — step \`${r.step.name ?? r.step.uses ?? '?'}\` ` +
          `(line ${r.step.line}): ${r.what}, but ${where} does not grant \`${scope}: ${r.level}\`. ` +
          `This fails at runtime, on the first run that reaches the step, as a 403 — or a 404 on ` +
          `a private repo — that reads as infrastructure rather than configuration.`,
        fix: `add \`${scope}: ${r.level === 'read' ? 'read' : 'write'}\` under the permissions block at line ${effective.line}, or hand the step an explicit non-default token`,
      });
    }
  }
}

if (asJson) {
  console.log(JSON.stringify({ findings, judged, skippedNoBlock, skippedDelegating }, null, 2));
  process.exit(findings.length > 0 ? 1 : 0);
}

if (findings.length > 0) {
  for (const f of findings) {
    console.error(`::error file=${f.file},line=${f.line}::${f.message}`);
    console.error(`        fix: ${f.fix}\n`);
  }
  console.error(
    `❌ ${findings.length} workflow-permissions problem(s): a job's steps need a scope its ` +
      `own permissions block does not grant. Nothing fails on the PR that causes this — it ` +
      `fails on the next run that reaches the step.`
  );
  process.exit(1);
}

console.log(
  `✅ workflow permissions: ${judged} job(s) judged against their steps; ` +
    `${skippedNoBlock} skipped with no explicit block (repo default / caller's token), ` +
    `${skippedDelegating} delegating.`
);
