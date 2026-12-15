import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { EMPTY_TREE, mergeBase } from '../merge-base.mjs';

let dir;
let git;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'merge-base-'));
  git = (args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
  git(['init', '-q', '-b', 'main']);
  git(['config', 'user.email', 'test@example.com']);
  git(['config', 'user.name', 'test']);
  writeFileSync(join(dir, 'a.md'), 'a\n');
  git(['add', '.']);
  git(['commit', '-qm', 'one']);
  git(['switch', '-qc', 'topic']);
  writeFileSync(join(dir, 'b.md'), 'b\n');
  git(['add', '.']);
  git(['commit', '-qm', 'two']);
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('mergeBase', () => {
  it('is where HEAD left the named branch', () => {
    expect(mergeBase(git, 'main', 'x')).toBe(git(['rev-parse', 'main']).trim());
  });

  it('is the empty tree itself on a first push, so every file reads as new', () => {
    expect(mergeBase(git, EMPTY_TREE, 'x')).toBe(EMPTY_TREE);
    expect(git(['diff', '--name-only', EMPTY_TREE, 'HEAD']).split('\n').filter(Boolean)).toEqual([
      'a.md',
      'b.md',
    ]);
  });

  it('names the missing base and what cannot be measured without it', () => {
    expect(() =>
      mergeBase(git, 'origin/main', 'the lines this branch adds cannot be found')
    ).toThrow(
      /no merge base between origin\/main and HEAD, so the lines this branch adds cannot be found\. .*--base <ref>/
    );
  });
});
