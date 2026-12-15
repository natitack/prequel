import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { EMPTY_TREE } from '../merge-base.mjs';

const CHANGED_SH = join(import.meta.dirname, '..', 'changed.sh');
let dir;

const git = (args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
const changedVs = (base) =>
  execFileSync('bash', ['-c', `. "${CHANGED_SH}"; changed_files_vs "$1"`, 'changed', base], {
    cwd: dir,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean);

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'changed-'));
  git(['init', '-q', '-b', 'main']);
  git(['config', 'user.email', 'test@example.com']);
  git(['config', 'user.name', 'test']);
  for (const [file, msg] of [
    ['a.md', 'one'],
    ['b.md', 'two'],
  ]) {
    if (msg === 'two') git(['switch', '-qc', 'topic']);
    writeFileSync(join(dir, file), `${file}\n`);
    git(['add', '.']);
    git(['commit', '-qm', msg]);
  }
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('changed_files_vs', () => {
  it('is what the branch changed since it left the base', () => {
    expect(changedVs('main')).toEqual(['b.md']);
  });

  it('is every file against the empty tree, the base of a first push', () => {
    expect(changedVs(EMPTY_TREE)).toEqual(['a.md', 'b.md']);
  });
});
