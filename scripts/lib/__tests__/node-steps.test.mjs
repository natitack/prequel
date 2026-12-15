/**
 * node-steps.mjs: which repository modules a workflow step runs. The oracles that judge a step's
 * API calls read what this returns, so a module it misses is a call no gate sees.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { MAX_DEPTH, entryModules, modulesRunBy } from '../node-steps.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'node-steps-test-'));
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

function file(rel, text) {
  mkdirSync(dirname(join(ROOT, rel)), { recursive: true });
  writeFileSync(join(ROOT, rel), text);
}

const paths = (text) => modulesRunBy(ROOT, text).map((m) => m.path);

describe('entryModules', () => {
  it('names the file a `node` command runs, with or without flags and quotes', () => {
    expect(
      entryModules(
        [
          'node tools/src/a.mjs --pr "$PR"',
          'out=$(node --no-warnings ./scripts/ci/b.mjs)',
          'node --max-old-space-size=4096 "scripts/c.js" x',
        ].join('\n')
      )
    ).toEqual(['tools/src/a.mjs', 'scripts/ci/b.mjs', 'scripts/c.js']);
  });

  it('a script passed to `node -e` or `node -p` is not a file', () => {
    expect(
      entryModules(`node -e 'require("./x.mjs")'\nnode -p "1"\nnode --input-type=module -e x`)
    ).toEqual([]);
  });

  it('names a module github-script imports from the workspace', () => {
    const script =
      'const { run } = await import(`${process.env.GITHUB_WORKSPACE}/tools/src/c.mjs`);';
    expect(entryModules(script)).toEqual(['tools/src/c.mjs']);
  });

  it('a word ending in node is not the command', () => {
    expect(entryModules('pnode tools/src/a.mjs\nmynode scripts/b.mjs')).toEqual([]);
  });

  it('names each module once', () => {
    expect(entryModules('node a.mjs\nnode ./a.mjs')).toEqual(['a.mjs']);
  });
});

describe('modulesRunBy', () => {
  file('m/entry.mjs', "import { b } from './b.mjs';\nexport * from '../lib/c.mjs';\nb();\n");
  file('m/b.mjs', "export const b = () => import('./d.mjs');\n");
  file('lib/c.mjs', "const e = require('./e.cjs');\nexport const c = 1;\n");
  file('lib/e.cjs', 'module.exports = 1;\n');
  file('m/d.mjs', "import { entry } from './entry.mjs';\nexport const d = 2;\n");

  it('follows relative imports, dynamic imports and requires, entries first', () => {
    expect(paths('node m/entry.mjs')).toEqual([
      'm/entry.mjs',
      'm/b.mjs',
      'm/d.mjs',
      'lib/c.mjs',
      'lib/e.cjs',
    ]);
  });

  it('reads each module once, so an import cycle ends', () => {
    expect(paths('node m/d.mjs').filter((p) => p === 'm/d.mjs')).toHaveLength(1);
  });

  it('returns each module without its comments', () => {
    file(
      'm/commented.mjs',
      '// await x.rest.issues.createComment(\nexport const y = 1; /* call( */\n'
    );
    const [m] = modulesRunBy(ROOT, 'node m/commented.mjs');
    expect(m.source).not.toContain('createComment');
    expect(m.source).toContain('export const y = 1;');
  });

  it('a commented-out import is not followed', () => {
    file('m/quiet.mjs', "// import { b } from './b.mjs';\nexport const q = 1;\n");
    expect(paths('node m/quiet.mjs')).toEqual(['m/quiet.mjs']);
  });

  it('a bare specifier is a package, not this repository, and is not followed', () => {
    file('m/pkg.mjs', "import { parse } from 'yaml';\nimport { x } from 'node:fs';\n");
    expect(paths('node m/pkg.mjs')).toEqual(['m/pkg.mjs']);
  });

  it('a path that does not exist, or leaves the root, is skipped', () => {
    file('m/away.mjs', "import { z } from '../../outside.mjs';\n");
    expect(paths('node m/missing.mjs\nnode ../escape.mjs\nnode m/away.mjs')).toEqual([
      'm/away.mjs',
    ]);
  });

  it(`stops after ${MAX_DEPTH} hops`, () => {
    for (let i = 0; i <= MAX_DEPTH + 1; i += 1) {
      file(`chain/${i}.mjs`, `import { n } from './${i + 1}.mjs';\n`);
    }
    expect(paths('node chain/0.mjs')).toHaveLength(MAX_DEPTH + 1);
  });
});
