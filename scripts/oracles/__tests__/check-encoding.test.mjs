import { afterAll, describe, expect, it } from 'vitest';
import { fixtureTrees, run, stage, track, write } from './oracle-fixture.mjs';

/**
 * `check-encoding.mjs` asks git for the tracked files under its own location,
 * so each case stages it into a fresh repository holding the files under test.
 */
const trees = fixtureTrees('encoding');
afterAll(trees.cleanup);

function encoding(files) {
  const root = trees.tree();
  const oracle = stage(root, 'scripts/oracles/check-encoding.mjs');
  for (const [rel, text] of Object.entries(files)) write(root, rel, text);
  track(root);
  return { root, oracle, ...run(process.execPath, [oracle, '--json'], { cwd: root }) };
}

const CLEAN = {
  'src/ok.ts': "export const tab = '\t';\r\n",
  // A binary type is exempt by extension, whatever its bytes.
  'public/icon.png': '\x89PNG\x00\x1b',
};

describe('check-encoding.mjs', () => {
  it('accepts text with only tab, LF and CR, and a binary type carrying NUL', () => {
    const r = encoding(CLEAN);
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout).findings).toEqual([]);
  });

  it('refuses a raw control byte, naming the file, the line, the byte and its escape', () => {
    const r = encoding({ ...CLEAN, 'src/bad.ts': "const a = 1;\nconst sep = '\x00';\n" });
    expect(r.code).toBe(1);
    expect(JSON.parse(r.stdout).findings).toEqual([
      expect.objectContaining({
        file: 'src/bad.ts',
        line: 2,
        name: 'NUL',
        remedy: '\\u0000',
        escapeApplies: true,
      }),
    ]);
  });

  it('refuses the same byte in a non-JS file without offering a JS escape as the fix', () => {
    const r = encoding({ ...CLEAN, 'docs/note.md': 'colour \x1b[31mred\n' });
    expect(r.code).toBe(1);
    const human = run(process.execPath, [r.oracle], { cwd: r.root });
    expect(human.code).toBe(1);
    expect(human.out).toContain('docs/note.md:1');
    expect(human.out).toContain('contains ESC (once) as a RAW BYTE');
    expect(human.out).toContain('This is not a JS/TS/JSON file, so \\u001b is NOT the fix here');
  });
});
