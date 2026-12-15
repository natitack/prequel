/**
 * check-migration-safety.sh: each case runs in a throwaway repo holding one migration, so a
 * `TRUNCATE` inside an identifier must stay silent and each real destructive statement fires.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { REPO_ROOT } from '../../lib/repo-root.mjs';

const SUT = join(REPO_ROOT, 'scripts', 'oracles', 'check-migration-safety.sh');
const work = mkdtempSync(join(tmpdir(), 'migration-safety-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

let n = 0;
const git = (cwd, ...args) => spawnSync('git', args, { cwd, encoding: 'utf8' });

/** Run the SUT over one committed migration; `fires` when it exits non-zero. */
function scan(lines, dir = 'workers/x/migrations') {
  n += 1;
  const repo = join(work, `case-${n}`);
  mkdirSync(join(repo, dir), { recursive: true });
  writeFileSync(join(repo, dir, '0001_case.sql'), `${lines.join('\n')}\n`);
  git(repo, 'init', '-q', '.');
  git(repo, 'config', 'user.email', 't@t');
  git(repo, 'config', 'user.name', 't');
  // Without the `origin/main` ref the diff is empty and every case passes while scanning nothing.
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'base');
  git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'migration');
  const r = spawnSync('bash', [SUT], { cwd: repo, encoding: 'utf8' });
  const out = `${r.stdout}${r.stderr}`;
  // A case that scanned nothing proves nothing, whichever way it came out.
  expect(out, 'VACUOUS: the SUT scanned no files').not.toContain('No SQL changes to check');
  return { got: r.status === 0 ? 'silent' : 'fires', out };
}

const expectScan = (want, lines, dir) => {
  const { got, out } = scan(lines, dir);
  expect(got, out).toBe(want);
};

describe('destructive SQL still fires, which is the whole point', () => {
  it('TRUNCATE TABLE', () => expectScan('fires', ['TRUNCATE TABLE notes;']));
  it('lowercase truncate', () => expectScan('fires', ['truncate table notes;']));
  it('DROP TABLE', () => expectScan('fires', ['DROP TABLE notes;']));
  it('DROP COLUMN', () => expectScan('fires', ['ALTER TABLE notes DROP COLUMN calls;']));
  it('DELETE FROM', () => expectScan('fires', ['DELETE FROM notes WHERE ts < 0;']));
  it('DROP INDEX', () => expectScan('fires', ['DROP INDEX idx_notes_ts;']));
});

describe('an acknowledged one is allowed through', () => {
  it('acknowledged drop', () =>
    expectScan('silent', [
      '-- DESTRUCTIVE: the replacement table is populated',
      'DROP TABLE forge_runs;',
    ]));
});

describe('an IDENTIFIER that merely contains a keyword does not', () => {
  it('a column named truncated', () =>
    expectScan('silent', ['ALTER TABLE notes ADD COLUMN truncated INTEGER;']));
  it('selecting it back', () => expectScan('silent', ['SELECT truncated FROM notes;']));
  it('an index over it', () => expectScan('silent', ['CREATE INDEX i ON notes (truncated);']));
});

describe('prose is not SQL', () => {
  it('a comment mentioning truncate', () =>
    expectScan('silent', [
      '-- the test harness truncates this table',
      'CREATE TABLE t (a INTEGER);',
    ]));
});
