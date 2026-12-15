#!/usr/bin/env node
/**
 * Keeps one open issue per workflow that is red on `main`. `main-red.yml` calls this when a run
 * finishes. A red run opens or comments on the issue; the next green run closes it.
 *
 * A job that never started is not a defect: GitHub fails it the same way as one that ran.
 *
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const LABELS = ['ci', 'bug'];

/**
 * Bot text with every `@mention` and `#123` reference outside a code span put in one, so a name
 * GitHub renders can neither page a person nor close an issue.
 * @param {string} text
 */
export function neutralise(text) {
  return String(text)
    .split(/(`[^`\n]*`)/)
    .map((part, i) =>
      i % 2 === 1 ? part : part.replace(/(^|[^\w`])([@#][\w-]+(?:\/[\w.-]+)?)/g, '$1`$2`')
    )
    .join('');
}

/**
 * The name a workflow file declares, or null. The event's `workflow_run.name` is the run's title,
 * which carries a commit when a workflow sets `run-name`, so the file name is the identity.
 *
 * @param {string} path as the event gives it: `.github/workflows/<file>`
 * @param {(path: string) => string} read
 */
export function workflowName(path, read = (file) => readFileSync(file, 'utf8')) {
  if (!/^\.github\/workflows\/[\w.-]+\.ya?ml$/.test(path ?? '')) return null;
  let text;
  try {
    text = read(path);
  } catch {
    return null;
  }
  const name = /^name:[ \t]*(.+?)[ \t]*$/m.exec(text)?.[1] ?? null;
  return name === null ? null : name.replace(/^(['"])(.*)\1$/, '$2');
}

/** The rolling issue's title, which is how the issue is found: changing it orphans the issue. */
export const titleFor = (workflow) => `\u{1F6A8} ${workflow} is red on main`;

/**
 * What a finished run means for the issue. A cancelled run is neither: a newer push superseded it,
 * and that run reports instead.
 *
 * @param {string} conclusion the run's own
 * @returns {'red'|'green'|'neither'}
 */
export function verdictOf(conclusion) {
  if (conclusion === 'success') return 'green';
  if (conclusion === 'failure' || conclusion === 'timed_out') return 'red';
  return 'neither';
}

const RED = new Set(['failure', 'timed_out', 'cancelled']);

/**
 * The jobs that did not pass. No runner means never acquired; no failing step means a lost runner.
 *
 * @param {{ name: string, conclusion: string|null, runner_name?: string|null,
 *   steps?: { name: string, conclusion: string|null }[] }[]} jobs
 * @returns {{ name: string, conclusion: string, started: boolean, step: string|null }[]}
 */
export function redJobs(jobs) {
  return jobs
    .filter((job) => RED.has(job.conclusion ?? ''))
    .map((job) => {
      const steps = job.steps ?? [];
      const started = !(steps.length === 0 && !job.runner_name);
      const step = steps.find((s) => s.conclusion === 'failure')?.name ?? null;
      return { name: job.name, conclusion: job.conclusion, started, step };
    });
}

const line = (job) => {
  if (!job.started) return `- \`${job.name}\` **never started**: no runner took it`;
  if (job.step !== null) return `- \`${job.name}\` failed at the step \`${job.step}\``;
  return `- \`${job.name}\` ended **${job.conclusion}** with no failing step`;
};

/**
 * The lines a red run adds to the issue.
 *
 * @param {{ sha: string, runUrl: string, runId: string, jobs: ReturnType<typeof redJobs> }} run
 */
export function renderRed({ sha, runUrl, runId, jobs }) {
  const ran = jobs.filter((job) => job.started);
  const lines = [`\u{1F534} Red on \`${sha.slice(0, 8)}\`: ${runUrl}`, '', ...jobs.map(line)];
  if (jobs.length > 0 && ran.every((job) => job.step === null)) {
    // Nothing that ran failed a step, so the code is not what is red.
    lines.push(
      '',
      `No job failed a step of its own. Run it again: \`gh run rerun ${runId} --failed\``
    );
  }
  return `${neutralise(lines.join('\n'))}\n`;
}

/**
 * What to do with the issue. Pure.
 *
 * @param {{ verdict: 'red'|'green'|'neither', open: { number: number, title: string }[],
 *   title: string }} input
 * @returns {{ action: 'create'|'comment'|'close'|'none', number?: number }}
 */
export function planIssue({ verdict, open, title }) {
  const existing = open.find((issue) => issue.title === title);
  if (verdict === 'red') {
    return existing ? { action: 'comment', number: existing.number } : { action: 'create' };
  }
  if (verdict === 'green' && existing) return { action: 'close', number: existing.number };
  return { action: 'none' };
}

/** CLI. `gh` is injectable so the suite drives it without a network. */
export function main(
  env,
  gh = (args) => execFileSync('gh', args, { encoding: 'utf8' }),
  read = undefined
) {
  const { RUN_ID, WORKFLOW_PATH, CONCLUSION, SHA, RUN_URL, GITHUB_REPOSITORY } = env;
  if (!RUN_ID || !WORKFLOW_PATH || !CONCLUSION || !SHA || !RUN_URL || !GITHUB_REPOSITORY) {
    console.error(
      'main-red: RUN_ID, WORKFLOW_PATH, CONCLUSION, SHA, RUN_URL and GITHUB_REPOSITORY are required'
    );
    return 2;
  }
  const WORKFLOW = workflowName(WORKFLOW_PATH, read);
  if (WORKFLOW === null) {
    console.error(`main-red: ${WORKFLOW_PATH} is no workflow here that declares a name`);
    return 2;
  }
  const verdict = verdictOf(CONCLUSION);
  const title = titleFor(WORKFLOW);
  const open = JSON.parse(
    gh([
      'issue',
      'list',
      '--label',
      LABELS[0],
      '--state',
      'open',
      '--limit',
      '100',
      '--json',
      'number,title',
    ])
  );
  const plan = planIssue({ verdict, open, title });
  if (plan.action === 'close') {
    gh([
      'issue',
      'close',
      String(plan.number),
      '--comment',
      `✅ Green again on \`${SHA.slice(0, 8)}\`: ${RUN_URL}`,
    ]);
  } else if (plan.action !== 'none') {
    const { jobs } = JSON.parse(
      gh([
        'api',
        `repos/${GITHUB_REPOSITORY}/actions/runs/${RUN_ID}/jobs?per_page=100&filter=latest`,
      ])
    );
    const red = renderRed({ sha: SHA, runUrl: RUN_URL, runId: RUN_ID, jobs: redJobs(jobs) });
    const file = join(mkdtempSync(join(tmpdir(), 'main-red-')), 'body.md');
    if (plan.action === 'comment') {
      writeFileSync(file, red);
      gh(['issue', 'comment', String(plan.number), '--body-file', file]);
    } else {
      writeFileSync(
        file,
        [
          `## \`${WORKFLOW}\` failed on \`main\``,
          '',
          'This is the one **rolling** issue for this workflow: a later red run adds a comment',
          'here, and the next green run closes it. `.github/workflows/main-red.yml` keeps it.',
          '',
          red,
        ].join('\n')
      );
      gh(['issue', 'create', '--title', title, '--label', LABELS.join(','), '--body-file', file]);
    }
  }
  console.log(
    `main-red: ${WORKFLOW} ${verdict}: ${plan.action}${plan.number ? ` #${plan.number}` : ''}`
  );
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.env);
}
