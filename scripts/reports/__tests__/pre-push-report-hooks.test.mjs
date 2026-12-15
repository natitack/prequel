import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Pins `hooks:report` reading a stats file that two hooks write. Pre-commit rows must not be
 * counted as pre-push runs, and `--hook pre-commit` reports them on their own.
 * The report runs with `XDG_CACHE_HOME` at a fixture and in an empty cwd, reading no real file.
 */
const SCRIPT = join(process.cwd(), 'reports', 'pre-push-report.mjs');
const root = mkdtempSync(join(tmpdir(), 'hooksreport-'));
const cwd = join(root, 'cwd');
mkdirSync(cwd);
mkdirSync(join(root, 'prequel'));

const ts = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const row = (hook, version, run, stage, duration, outcome, extra = {}) =>
  JSON.stringify({
    ts,
    hook,
    hook_version: version,
    run_id: run,
    stage,
    duration_s: duration,
    outcome,
    ...extra,
  });
writeFileSync(
  join(root, 'prequel', 'hook-stats.jsonl'),
  [
    row('pre-push', 4, 'p1', 'docs', 1, 'pass'),
    row('pre-push', 4, 'p1', '_total', 40, 'pass', { deferred: '' }),
    row('pre-commit', 1, 'c1', 'lint-staged', 30, 'pass'),
    row('pre-commit', 1, 'c1', 'tests', 60, 'warn'),
    row('pre-commit', 1, 'c1', '_total', 91, 'pass'),
    row('pre-commit', 2, 'c2', 'lint-staged', 10, 'pass'),
    row('pre-commit', 2, 'c2', '_total', 11, 'pass'),
    row('pre-commit', 2, 'c3', 'lint-staged', 4, 'pass'),
    row('pre-commit', 2, 'c3', '_total', 5, 'pass'),
    '',
  ].join('\n')
);

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const report = (...flags) => {
  const r = spawnSync('node', [SCRIPT, ...flags], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, XDG_CACHE_HOME: root },
  });
  expect(r.status, `stderr: ${r.stderr}`).toBe(0);
  return r.stdout;
};

describe('hooks:report separates the hooks sharing one stats file', () => {
  it('counts only pre-push rows by default', () => {
    const out = JSON.parse(report('--json'));
    expect(Object.keys(out)).toEqual(['current']);
    expect(out.current.runs).toBe(1);
    expect(Object.keys(out.current.stages)).toEqual(['docs']);
  });

  it('reports pre-commit rows under --hook pre-commit, v1 apart from the current gate', () => {
    const out = JSON.parse(report('--json', '--hook', 'pre-commit'));
    expect(Object.keys(out).sort()).toEqual(['current', 'legacy']);
    expect(out.legacy.runs).toBe(1);
    expect(out.legacy.stages.tests).toMatchObject({ ran: 1 });
    expect(out.current.runs).toBe(2);
    expect(out.current.max).toBe(11);
    expect(Object.keys(out.current.stages)).toEqual(['lint-staged']);
    expect(out.current.stages['lint-staged']).toMatchObject({ ran: 2, p50: 10 });
  });

  it('prints pre-commit text without the pre-push-only guardrails', () => {
    const out = report('--hook', 'pre-commit');
    expect(out).toContain('LEGACY pre-commit gate (hook_version < 2)');
    expect(out).toContain('── pre-commit gate ──');
    expect(out).toContain('runs 2');
    expect(out).not.toContain('Phase 1');
    expect(out).not.toContain('SLO');
  });

  it('rejects a hook it has no rows schema for', () => {
    const r = spawnSync('node', [SCRIPT, '--hook', 'post-merge'], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, XDG_CACHE_HOME: root },
    });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('--hook');
  });
});
