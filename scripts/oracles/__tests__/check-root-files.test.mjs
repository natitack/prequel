/**
 * check-root-files.mjs, the repository-root oracle. Nothing downstream shows a file that breaks
 * nothing, so each case hands the oracle a defect.
 *
 * Each case builds a throwaway git repo and runs the real oracle in it; a stub would prove only
 * itself. `git add` is enough, since the oracle reads the index. The first case asserts this
 * repository's root is clean.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { REPO_ROOT } from '../../lib/repo-root.mjs';

const ORACLE = join(REPO_ROOT, 'scripts', 'oracles', 'check-root-files.mjs');
const TMP = mkdtempSync(join(tmpdir(), 'root-files-test-'));
afterAll(() => rmSync(TMP, { recursive: true, force: true }));

const BASE_DIRS = { scripts: 'the oracle', config: 'the ledger' };

/**
 * A repo holding the oracle, `ledger` as config/root-files.json (none when null), and `files`
 * staged. Resolves to the oracle's exit status and combined output there.
 */
function oracleIn(name, ledger, files = []) {
  const dir = join(TMP, name);
  mkdirSync(join(dir, 'scripts/oracles'), { recursive: true });
  mkdirSync(join(dir, 'config'), { recursive: true });
  copyFileSync(ORACLE, join(dir, 'scripts/oracles/check-root-files.mjs'));
  spawnSync('git', ['init', '-q'], { cwd: dir });
  if (ledger !== null) writeFileSync(join(dir, 'config/root-files.json'), JSON.stringify(ledger));
  for (const f of files) {
    mkdirSync(join(dir, f, '..'), { recursive: true });
    writeFileSync(join(dir, f), '');
  }
  spawnSync('git', ['add', '-A'], { cwd: dir });
  const r = spawnSync('node', ['scripts/oracles/check-root-files.mjs'], {
    cwd: dir,
    encoding: 'utf8',
  });
  return { rc: r.status, out: `${r.stdout}${r.stderr}` };
}

describe('root-files: this repository', () => {
  // The invariant itself: a failure here is an undeclared entry at the root.
  it("this repository's root is fully declared", () => {
    const r = spawnSync('node', [ORACLE], { cwd: REPO_ROOT, encoding: 'utf8' });
    expect(`${r.stdout}${r.stderr}`).toContain('✓ root-files:check');
    expect(r.status).toBe(0);
  });
});

describe('root-files: the violations', () => {
  it('an undeclared root file is R1, and the finding names it', () => {
    const r = oracleIn(
      'undeclared',
      { files: { 'README.md': 'the readme' }, directories: BASE_DIRS },
      ['README.md', 'NOTES.md']
    );
    expect(r.rc).toBe(1);
    expect(r.out).toContain('R1');
    expect(r.out).toContain('NOTES.md');
  });

  // The defect that produced this oracle: the message says shell debris, not a forgotten file.
  it('a glob-literal filename is refused, and the mechanism is named', () => {
    const r = oracleIn(
      'globname',
      { files: { 'README.md': 'the readme' }, directories: BASE_DIRS },
      ['README.md', 'acp-*']
    );
    expect(r.rc).toBe(1);
    expect(r.out).toContain('R1');
    expect(r.out).toContain('unquoted redirect');
  });

  it('a declaration whose file is gone is R2', () => {
    const r = oracleIn(
      'stale',
      {
        files: { 'README.md': 'the readme', 'GONE.md': 'deleted three commits ago' },
        directories: BASE_DIRS,
      },
      ['README.md']
    );
    expect(r.rc).toBe(1);
    expect(r.out).toContain('R2');
    expect(r.out).toContain('GONE.md');
  });

  it('an undeclared top-level directory is R3', () => {
    const r = oracleIn(
      'straydir',
      { files: { 'README.md': 'the readme' }, directories: BASE_DIRS },
      ['README.md', 'vendor/thing.js']
    );
    expect(r.rc).toBe(1);
    expect(r.out).toContain('R3');
    expect(r.out).toContain('vendor/');
  });

  it('a directory declaration with nothing tracked under it is R4', () => {
    const r = oracleIn(
      'stalerdir',
      {
        files: { 'README.md': 'the readme' },
        directories: { ...BASE_DIRS, lab: 'removed last month' },
      },
      ['README.md']
    );
    expect(r.rc).toBe(1);
    expect(r.out).toContain('R4');
    expect(r.out).toContain('lab/');
  });

  // Nothing found never reads as nothing wrong: an empty tree is a failure, not a pass.
  it('an empty derivation is R5 rather than a green run', () => {
    const r = oracleIn('empty', { files: {}, directories: {} });
    expect(r.rc).toBe(1);
    expect(r.out).toContain('R5');
  });

  // What stops the ledger becoming a way to silence the gate.
  it('a declaration with a blank reason is R6', () => {
    const r = oracleIn(
      'noreason',
      { files: { 'README.md': 'the readme', 'mystery.txt': '   ' }, directories: BASE_DIRS },
      ['README.md', 'mystery.txt']
    );
    expect(r.rc).toBe(1);
    expect(r.out).toContain('R6');
    expect(r.out).toContain('mystery.txt');
  });
});

describe('root-files: the clean cases', () => {
  // A check that fails on everything is as useless as one that fails on nothing.
  it('a fully declared root passes and exits 0', () => {
    const r = oracleIn(
      'clean',
      {
        files: { 'README.md': 'the readme', 'package.json': 'the root workspace' },
        directories: BASE_DIRS,
      },
      ['README.md', 'package.json']
    );
    expect(r.rc).toBe(0);
    expect(r.out).toContain('✓ root-files:check');
  });

  it('a missing ledger fails loudly rather than checking nothing', () => {
    const r = oracleIn('noledger', null, ['README.md']);
    expect(r.rc).toBe(1);
    expect(r.out).toContain('config/root-files.json');
  });
});
