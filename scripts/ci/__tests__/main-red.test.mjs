import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { REPO_ROOT as ROOT } from '../../lib/repo-root.mjs';
import {
  main,
  neutralise,
  planIssue,
  redJobs,
  renderRed,
  titleFor,
  verdictOf,
  workflowName,
} from '../main-red.mjs';

/** ci.yml's own `name:`, so the suite follows a rename of the workflow. */
const CI_NAME = parse(readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8')).name;
const TITLE = titleFor(CI_NAME);

/**
 * The shapes are GitHub's own: one run lost a job to lanes no runner took, another failed `Go`.
 */
const neverStarted = { name: 'CI Status Check', conclusion: 'failure', runner_name: '', steps: [] };
const failedStep = {
  name: 'Checks · lint, Go, bundles',
  conclusion: 'failure',
  runner_name: 'GitHub Actions 2',
  steps: [
    { name: 'ESLint', conclusion: 'success' },
    { name: 'Go', conclusion: 'failure' },
  ],
};
const lostRunner = {
  name: 'Tests · units',
  conclusion: 'cancelled',
  runner_name: 'GitHub Actions 1',
  steps: [{ name: 'Unit tests', conclusion: 'cancelled' }],
};
const passed = { name: 'Detect changes', conclusion: 'success', runner_name: 'r', steps: [] };

describe('verdictOf', () => {
  it.each([
    ['success', 'green'],
    ['failure', 'red'],
    ['timed_out', 'red'],
    ['cancelled', 'neither'],
    ['skipped', 'neither'],
  ])('reads %s as %s', (conclusion, verdict) => {
    expect(verdictOf(conclusion)).toBe(verdict);
  });
});

describe('redJobs', () => {
  it('tells a job no runner took from one that failed a step', () => {
    expect(redJobs([passed, neverStarted, failedStep, lostRunner])).toEqual([
      { name: 'CI Status Check', conclusion: 'failure', started: false, step: null },
      { name: 'Checks · lint, Go, bundles', conclusion: 'failure', started: true, step: 'Go' },
      { name: 'Tests · units', conclusion: 'cancelled', started: true, step: null },
    ]);
  });

  it('reads a job with `steps: []` and no runner as never started, whatever GitHub concluded', () => {
    expect(redJobs([{ name: 'Detect changes', conclusion: 'failure', steps: [] }])[0].started).toBe(
      false
    );
  });
});

describe('renderRed', () => {
  const run = { sha: 'c5415fa6aaaabbbb', runUrl: 'https://example.test/run/1', runId: '1' };

  it('names each job and what happened to it', () => {
    const text = renderRed({ ...run, jobs: redJobs([neverStarted, failedStep]) });
    expect(text).toContain('Red on `c5415fa6`: https://example.test/run/1');
    expect(text).toContain('- `CI Status Check` **never started**: no runner took it');
    expect(text).toContain('- `Checks · lint, Go, bundles` failed at the step `Go`');
    expect(text).not.toContain('gh run rerun');
  });

  it('says to run it again when no job failed a step of its own', () => {
    const text = renderRed({ ...run, jobs: redJobs([neverStarted, lostRunner]) });
    expect(text).toContain('- `Tests · units` ended **cancelled** with no failing step');
    expect(text).toContain('`gh run rerun 1 --failed`');
  });

  it('cannot close an issue or page a person from a job’s name', () => {
    const jobs = redJobs([{ ...failedStep, name: 'fixes #12 @someone' }]);
    expect(renderRed({ ...run, jobs })).toContain('`fixes #12 @someone`');
    const escaping = redJobs([{ ...failedStep, name: 'x` @someone `y' }]);
    expect(renderRed({ ...run, jobs: escaping })).toContain('`@someone`');
  });
});

describe('workflowName', () => {
  it('reads the name each watched workflow declares, from the real files', () => {
    expect(
      workflowName('.github/workflows/ci.yml', (p) => readFileSync(join(ROOT, p), 'utf8'))
    ).toBe(CI_NAME);
  });

  it('is the name and never the run’s title, whatever `run-name` says', () => {
    const file = "name: 'Cache warm'\nrun-name: 'Cache warm · ${{ github.sha }}'\n";
    expect(workflowName('.github/workflows/cache-warm.yml', () => file)).toBe('Cache warm');
  });

  it('is null for a path that is no workflow file, one that is missing, and one with no name', () => {
    expect(workflowName('../../etc/passwd', () => 'name: x')).toBeNull();
    expect(workflowName('.github/workflows/../../x.yml', () => 'name: x')).toBeNull();
    expect(workflowName(undefined, () => 'name: x')).toBeNull();
    expect(
      workflowName('.github/workflows/gone.yml', () => {
        throw new Error('ENOENT');
      })
    ).toBeNull();
    expect(workflowName('.github/workflows/anon.yml', () => 'on: push\n')).toBeNull();
  });
});

describe('planIssue', () => {
  const open = [
    { number: 3, title: titleFor('Cache warm') },
    { number: 9, title: TITLE },
  ];

  it.each([
    ['red', open, { action: 'comment', number: 9 }],
    ['red', open.slice(0, 1), { action: 'create' }],
    ['green', open, { action: 'close', number: 9 }],
    ['green', open.slice(0, 1), { action: 'none' }],
    ['neither', open, { action: 'none' }],
  ])('a %s run', (verdict, issues, plan) => {
    expect(planIssue({ verdict, open: issues, title: TITLE })).toEqual(plan);
  });
});

describe('main', () => {
  const env = {
    RUN_ID: '38467224381',
    WORKFLOW_PATH: '.github/workflows/ci.yml',
    CONCLUSION: 'failure',
    SHA: 'c5415fa6aaaabbbb',
    RUN_URL: 'https://example.test/run/38467224381',
    GITHUB_REPOSITORY: 'o/r',
  };
  const fake = (open, jobs = [neverStarted, failedStep]) => {
    const calls = [];
    const gh = (args) => {
      calls.push(args);
      if (args[0] === 'issue' && args[1] === 'list') return JSON.stringify(open);
      if (args[0] === 'api') return JSON.stringify({ jobs });
      return '';
    };
    return { calls, gh };
  };
  const bodyOf = (args) => readFileSync(args[args.indexOf('--body-file') + 1], 'utf8');
  // The workflow runs it from the repository's root; the suite does not.
  const read = (path) => readFileSync(join(ROOT, path), 'utf8');

  it('opens the issue on the first red run, labelled as the staging one is', () => {
    const { calls, gh } = fake([]);
    expect(main(env, gh, read)).toBe(0);
    expect(calls[1]).toEqual([
      'api',
      'repos/o/r/actions/runs/38467224381/jobs?per_page=100&filter=latest',
    ]);
    const create = calls[2];
    expect(create.slice(0, 6)).toEqual(['issue', 'create', '--title', TITLE, '--label', 'ci,bug']);
    expect(bodyOf(create)).toContain('**never started**');
    expect(bodyOf(create)).toContain('failed at the step `Go`');
  });

  it('comments on the open issue on a later red run', () => {
    const { calls, gh } = fake([{ number: 9, title: TITLE }]);
    main(env, gh, read);
    expect(calls[2].slice(0, 3)).toEqual(['issue', 'comment', '9']);
  });

  it('closes it on green, and reads no jobs to do so', () => {
    const { calls, gh } = fake([{ number: 9, title: TITLE }]);
    main({ ...env, CONCLUSION: 'success' }, gh, read);
    expect(calls).toHaveLength(2);
    expect(calls[1].slice(0, 3)).toEqual(['issue', 'close', '9']);
  });

  it('does nothing for a cancelled run, or a green one with no issue open', () => {
    for (const CONCLUSION of ['cancelled', 'success']) {
      const { calls, gh } = fake([]);
      expect(main({ ...env, CONCLUSION }, gh, read)).toBe(0);
      expect(calls).toHaveLength(1);
    }
  });

  it('finds the issue by the workflow’s name, for a workflow whose runs are titled by commit', () => {
    const { calls, gh } = fake([{ number: 3, title: titleFor('Cache warm') }]);
    const titled = (p) =>
      p.endsWith('cache-warm.yml') ? "name: 'Cache warm'\nrun-name: 'Cache warm · abc'\n" : read(p);
    main({ ...env, WORKFLOW_PATH: '.github/workflows/cache-warm.yml' }, gh, titled);
    expect(calls[2].slice(0, 3)).toEqual(['issue', 'comment', '3']);
  });

  it('refuses a path that is no workflow of this checkout, before it asks GitHub anything', () => {
    const { calls, gh } = fake([]);
    expect(main({ ...env, WORKFLOW_PATH: '.github/workflows/gone.yml' }, gh, read)).toBe(2);
    expect(calls).toEqual([]);
  });

  it('refuses to run without the run it reports', () => {
    expect(main({ ...env, RUN_ID: '' }, () => '', read)).toBe(2);
  });
});

describe('main-red.yml', () => {
  const workflow = parse(readFileSync(join(ROOT, '.github/workflows/main-red.yml'), 'utf8'));
  const names = (file) => parse(readFileSync(join(ROOT, '.github/workflows', file), 'utf8')).name;

  it('listens to workflows by the names they declare, CI among them', () => {
    const declared = readdirSync(join(ROOT, '.github/workflows'))
      .filter((file) => /\.ya?ml$/.test(file))
      .map(names);
    const watched = workflow.on.workflow_run.workflows;
    expect(watched).toContain(names('ci.yml'));
    expect(watched.filter((name) => !declared.includes(name))).toEqual([]);
    expect(workflow.on.workflow_run.branches).toEqual(['main']);
  });

  it('hands the script the run through the environment, never through the script text', () => {
    const step = workflow.jobs.report.steps.at(-1);
    expect(step.run).toBe('node scripts/ci/main-red.mjs');
    expect(Object.keys(step.env).sort()).toEqual(
      ['CONCLUSION', 'GH_TOKEN', 'RUN_ID', 'RUN_URL', 'SHA', 'WORKFLOW_PATH'].sort()
    );
  });

  it('takes the workflow from its file path: `workflow_run.name` is a run’s title', () => {
    const text = readFileSync(join(ROOT, '.github/workflows/main-red.yml'), 'utf8');
    expect(text).not.toMatch(/\$\{\{\s*github\.event\.workflow_run\.name\s*\}\}/);
    expect(workflow.jobs.report.steps.at(-1).env.WORKFLOW_PATH).toBe(
      '${{ github.event.workflow_run.path }}'
    );
  });

  it('never reports a pull request’s run', () => {
    expect(workflow.jobs.report.if).toContain("workflow_run.event != 'pull_request'");
  });
});

describe('neutralise', () => {
  it('puts a mention and an issue reference in a code span, and leaves code spans alone', () => {
    expect(neutralise('ping @a and #7, see `@b #8`; mail a@b.c; ## heading')).toBe(
      'ping `@a` and `#7`, see `@b #8`; mail a@b.c; ## heading'
    );
    expect(neutralise('owner/repo#9 and @org/team')).toBe('owner/repo#9 and `@org/team`');
  });
});
