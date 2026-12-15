import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, afterEach } from 'vitest';
import { copyScriptsTree } from '../seed-repo.mjs';

describe('copyScriptsTree', () => {
  let scratch;

  afterEach(() => {
    if (scratch) rmSync(scratch, { recursive: true, force: true });
  });

  it('copies scripts/, omitting top-level coverage/ and node_modules/ only', () => {
    scratch = mkdtempSync(join(tmpdir(), 'seed-repo-test-'));
    const src = join(scratch, 'scripts');
    const dest = join(scratch, 'dest');

    mkdirSync(join(src, 'coverage', 'tmp', 'some-uuid'), { recursive: true });
    writeFileSync(join(src, 'coverage', 'tmp', 'some-uuid', 'x.txt'), 'transient');
    mkdirSync(join(src, 'node_modules', '.pnpm', 'vitest'), { recursive: true });
    writeFileSync(join(src, 'node_modules', '.pnpm', 'vitest', 'index.js'), 'dep');
    mkdirSync(join(src, 'dev'), { recursive: true });
    writeFileSync(join(src, 'dev', 'something.mjs'), 'known content');
    writeFileSync(join(src, 'coverage-extra.mjs'), 'survivor');

    copyScriptsTree(src, dest);

    expect(existsSync(join(dest, 'coverage'))).toBe(false);
    expect(existsSync(join(dest, 'node_modules'))).toBe(false);
    expect(readFileSync(join(dest, 'dev', 'something.mjs'), 'utf8')).toBe('known content');
    expect(readFileSync(join(dest, 'coverage-extra.mjs'), 'utf8')).toBe('survivor');
  });
});
