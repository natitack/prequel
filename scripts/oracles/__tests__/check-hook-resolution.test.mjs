/**
 * A tripwire that never fires is no tripwire, so every invariant has a case that breaks it.
 * Each fixture copies the real `.husky/`, so it tracks the actual guard, not a second copy.
 * The optional `<checkout-root>` argument changes which tree is inspected, never the verdict.
 *
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { REPO_ROOT } from '../../lib/repo-root.mjs';

const REPO = REPO_ROOT.replace(/\/$/, '');
const SUT = 'scripts/oracles/check-hook-resolution.sh';
const TMPROOT = mkdtempSync(join(tmpdir(), 'hook-oracle-test.'));
afterAll(() => rmSync(TMPROOT, { recursive: true, force: true }));

let n = 0;
const git = (d, ...args) => spawnSync('git', ['-C', d, ...args], { encoding: 'utf8' });

/**
 * `--chmod=+x`: a fresh `git init` fixture would otherwise inherit the umask's mode.
 */
function fixture(name) {
  const d = join(TMPROOT, name);
  mkdirSync(join(d, '.husky', '_'), { recursive: true });
  mkdirSync(join(d, 'scripts', 'oracles'), { recursive: true });
  for (const f of ['pre-push', 'pre-commit'])
    copyFileSync(join(REPO, '.husky', f), join(d, '.husky', f));
  for (const f of ['h', 'pre-push', 'pre-commit']) {
    copyFileSync(join(REPO, '.husky', '_', f), join(d, '.husky', '_', f));
  }
  for (const f of ['pre-push', 'pre-commit', '_/pre-push', '_/pre-commit'])
    chmodSync(join(d, '.husky', f), 0o755);
  copyFileSync(join(REPO, SUT), join(d, SUT));
  git(d, 'init', '-q');
  git(d, 'config', 'user.email', 't@t');
  git(d, 'config', 'user.name', 't');
  git(d, 'config', 'core.hooksPath', '.husky/_');
  git(d, 'add', '-A');
  git(d, 'update-index', '--chmod=+x', '.husky/pre-push', '.husky/pre-commit');
  return d;
}

/** Break a fresh fixture with `mutation`, then run the fixture's oracle over it. */
function expectCase(wantRc, wantOut, mutation) {
  n += 1;
  const d = fixture(`case${n}`);
  const caseTmp = mkdtempSync(join(TMPROOT, `tmp${n}.`));
  spawnSync('bash', ['-c', mutation], { cwd: d, env: { ...process.env, CASE_TMP: caseTmp } });
  const r = spawnSync('bash', [join(d, SUT), d], { encoding: 'utf8' });
  const out = `${r.stdout}${r.stderr}`;
  expect(r.status, out).toBe(wantRc);
  if (wantOut) expect(out).toContain(wantOut);
}

describe('the happy path', () => {
  it('a pristine checkout passes', () => expectCase(0, 'OK:', 'true'));
});

describe('A · the guard must be present', () => {
  it('pre-push guard removed', () =>
    expectCase(
      1,
      '.husky/pre-push has no hook-resolution guard',
      "sed -i '/^case $0 in/,/^unset prepush_self/d' .husky/pre-push"
    ));
  it('pre-commit guard removed', () =>
    expectCase(
      1,
      '.husky/pre-commit has no hook-resolution guard',
      "sed -i '/^case $0 in/,/^unset _pc_self/d' .husky/pre-commit"
    ));
  it('only the exec dropped (partial gutting)', () =>
    expectCase(
      1,
      'no hook-resolution guard',
      `sed -i 's|exec bash "$prepush_want/pre-push"|true|' .husky/pre-push`
    ));
});

describe('B · and it must run before the first CWD-dependent line', () => {
  it('guard moved below the cd', () =>
    expectCase(
      1,
      'AFTER',
      String.raw`
  awk "/^case \\\$0 in/,/^unset prepush_self/" .husky/pre-push > "$CASE_TMP/g"
  sed -i "/^case \\\$0 in/,/^unset prepush_self/d" .husky/pre-push
  awk -v g="$CASE_TMP/g" "{print} /^cd \"\\\$\\(git rev-parse --show-toplevel\\)\"/{while((getline l<g)>0) print l}" \
    .husky/pre-push > "$CASE_TMP/p" && mv "$CASE_TMP/p" .husky/pre-push`
    ));
  it('the anchor line itself deleted', () =>
    expectCase(
      1,
      'no longer contains the line this oracle orders the guard against',
      `sed -i '/^cd "$(git rev-parse --show-toplevel)"/d' .husky/pre-push`
    ));
});

describe('C · git must be willing to run the hook at all', () => {
  it('pre-push not executable in the index', () =>
    expectCase(1, 'not 100755', 'git update-index --chmod=-x .husky/pre-push'));
});

describe("D · git's own lookup must land in this checkout", () => {
  it('hooksPath points at another checkout', () =>
    expectCase(1, `not ${TMPROOT}`, `git config core.hooksPath '${REPO}/.husky/_'`));
  it('hooksPath points nowhere', () =>
    expectCase(1, 'which does not exist', 'git config core.hooksPath .husky/nope'));
});

// `core.bare` is per-worktree under `worktreeConfig`, so the repair must be printed.
describe('D2 · core.bare, the other half of the worktreeConfig hazard', () => {
  it('core.bare true with no per-worktree override', () =>
    expectCase(1, 'does not resolve as a work tree', 'git config core.bare true'));
  it('and it names the exact repair', () =>
    expectCase(1, 'git config --worktree core.bare false', 'git config core.bare true'));
  // A pinned per-worktree `false` beats a shared `true`.
  it('a per-worktree pin survives the migration', () =>
    expectCase(
      0,
      'OK:',
      'git config extensions.worktreeConfig true && git config --worktree core.bare false && git config core.bare true'
    ));
});

describe("E · husky's shims, and the $0 premise the guards rest on", () => {
  it('shim missing', () => expectCase(1, '.husky/_/pre-push is missing', 'rm .husky/_/pre-push'));
  it('_/h missing', () => expectCase(1, '.husky/_/h is missing', 'rm .husky/_/h'));
  it('_/h no longer resolves from $0', () =>
    expectCase(
      1,
      'no longer derives the real hook',
      `printf '#!/bin/sh\\nsh -e "$PWD/.husky/$(basename "$0")"\\n' > .husky/_/h`
    ));
});

describe('usage', () => {
  const run = (...args) =>
    spawnSync('bash', [SUT, ...args], { cwd: REPO, encoding: 'utf8' }).status;
  it('an option-looking argument exits 2', () => expect(run('--only', 'A')).toBe(2));
  it('a non-directory argument exits 2', () => expect(run('/definitely/not/here')).toBe(2));
});
