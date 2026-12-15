import { describe, expect, it } from 'vitest';
import { codeSignature, isDirective, languageOf, readComments } from '../../lib/comments.mjs';
import {
  commentRuns,
  compareFile,
  contentFindings,
  defaultBase,
  density,
  inAreas,
  isScanned,
  judgeFile,
  loadConfig,
  openings,
  parseAddedLines,
  run,
  stripCode,
} from '../check-code-comments.mjs';

const CFG = loadConfig({ comments: { acronyms: ['HTTP', 'JSON'] } });
const prose = (rel, src) => readComments(rel, src).comments.map((c) => [c.line, c.kind, c.text]);
const rules = (text, prev = null) => contentFindings(text, prev, CFG.acronyms);

describe('languageOf and isScanned', () => {
  it('reads source and config, and nothing generated or declared', () => {
    expect(languageOf('a/b.tsx')).toBe('js');
    expect(languageOf('a/b.go')).toBeNull();
    expect(languageOf('.husky/pre-push')).toBe('hash');
    expect(languageOf('x/Dockerfile.dev')).toBe('hash');
    expect(languageOf('a/b.d.ts')).toBeNull();
    expect(languageOf('a/b.md')).toBeNull();
    expect(isScanned('packages/x/src/client.gen.ts')).toBe(false);
    expect(isScanned('.agents/recipes/forge.yaml')).toBe(false);
    expect(isScanned('workers/x/test/fixtures/a.ts')).toBe(false);
    expect(isScanned('workers/x/src/a.ts')).toBe(true);
  });
});

describe('readComments', () => {
  it('reads JS comments and not comment-like text in strings, templates or regexes', () => {
    const src = [
      'const a = "// not a comment";',
      'const b = `/* nor ${"this"} */`;',
      'const c = /\\/\\/x/;',
      '// a real one',
      'f(); /* trailing */',
      '/**',
      ' * Doc text.',
      ' */',
    ].join('\n');
    expect(prose('a.ts', src)).toEqual([
      [4, 'line', 'a real one'],
      [5, 'block', 'trailing'],
      [7, 'doc', 'Doc text.'],
    ]);
  });

  it('reads JSX text as code, and a comment in braces as a comment', () => {
    const src =
      'export const A = () => (\n  <a href="x">see http://example.com</a>\n  {/* why */}\n);';
    expect(prose('a.tsx', src)).toEqual([[3, 'block', 'why']]);
  });

  it('skips a shebang and heredoc bodies in shell', () => {
    const src =
      "#!/usr/bin/env bash\n# real\ncat <<'EOF'\n# payload\nEOF\necho hi # trailing is code";
    expect(prose('a.sh', src)).toEqual([[2, 'line', 'real']]);
    expect([...readComments('a.sh', src).codeLines]).toEqual([3, 4, 5, 6]);
  });

  it('reads every JSON $comment, joined, on its key line', () => {
    const src = '{\n  "$comment": ["one", "two"],\n  "a": { "$comment": "three" }\n}';
    expect(prose('a.json', src)).toEqual([
      [2, 'json', 'one two'],
      [3, 'json', 'three'],
    ]);
  });

  it('classes directives and JSDoc type tags apart from prose', () => {
    expect(isDirective('eslint-disable-next-line no-console -- a reason')).toBe(true);
    expect(isDirective('@ts-expect-error the types lag')).toBe(true);
    expect(isDirective('shellcheck disable=SC2086')).toBe(true);
    expect(isDirective('eslint is the linter here')).toBe(false);
    const src = '/** @param {string} a\n *  @returns {number} */\nexport const f = (a) => 1;';
    expect(readComments('a.mjs', src).comments.map((c) => c.kind)).toEqual(['type', 'type']);
    const multi =
      '/**\n * @param {{\n *   a: string,\n *   b: number\n * }} opts\n * Prose.\n */\nexport const g = (opts) => opts;';
    expect(readComments('a.mjs', multi).comments.map((c) => c.kind)).toEqual([
      'type',
      'type',
      'type',
      'type',
      'doc',
    ]);
  });
});

describe('codeSignature and compareFile', () => {
  const before = '// old words\n// eslint-disable-next-line no-console\nconsole.log(1);\n';
  it('accepts a comment-only edit', () => {
    const after =
      '// new words, rewrapped\n// eslint-disable-next-line no-console\nconsole.log(1);\n';
    expect(codeSignature('a.ts', before)).toBe(codeSignature('a.ts', after));
    expect(compareFile('a.ts', before, after)).toEqual([]);
  });
  it('refuses a code change', () => {
    expect(compareFile('a.ts', before, before.replace('1', '2'))).toEqual([
      'code changed, not only comments',
    ]);
  });
  it('refuses a removed directive', () => {
    const after = 'console.log(1);\n';
    expect(compareFile('a.ts', before, after)).toEqual([
      'a directive was removed: eslint-disable-next-line no-console',
    ]);
  });
  it('lets a JSON $comment change and nothing else', () => {
    expect(compareFile('a.json', '{"$comment":"x","a":1}', '{"a":1}')).toEqual([]);
    expect(compareFile('a.json', '{"a":1}', '{"a":2}')).toHaveLength(1);
  });
});

describe('commentRuns and density', () => {
  it('counts a run across decoration, and breaks it at code or a blank line', () => {
    const src = '/**\n * one\n *\n * two\n */\nx();\n// three\n\n// four';
    const r = readComments('a.ts', src);
    const runs = commentRuns(r.comments, r.codeLines, src.split('\n'));
    expect(runs.map((x) => [x.start, x.lines])).toEqual([
      [2, 2],
      [7, 1],
      [9, 1],
    ]);
  });
  it('allows the larger of the floor and the percentage of code lines', () => {
    const lines = (n) => new Set(Array.from({ length: n }, (_, i) => i + 1));
    const c = (n) =>
      Array.from({ length: n }, (_, i) => ({ line: 1000 + i, kind: 'line', text: 'x' }));
    expect(density(c(4), lines(10), CFG)).toEqual({ comment: 4, code: 10, allowed: 4 });
    expect(density(c(5), lines(100), CFG).allowed).toBe(10);
    expect(density(c(5), lines(101), CFG).allowed).toBe(11);
  });
});

describe('displayedDocs', () => {
  it('leaves the JSDoc a page displays out of K2, and holds it to the content rules', () => {
    const src = `${'/** Shown. */\nexport function A() {}\n'.repeat(6)}/** NOTE: internal. */\nconst b = 1;\n`;
    const shown = { ...CFG, displayedDocs: ['lab/ui/previews'] };
    const k2 = (cfg) => judgeFile('lab/ui/previews/X.tsx', src, cfg).findings.map((f) => f.id);
    expect(k2(CFG)).toContain('K2');
    expect(k2(shown)).not.toContain('K2');
    expect(k2(shown)).toContain('K7');
  });
});

describe('content rules', () => {
  it('K3 finds dates and run ids, not a date inside a code span', () => {
    expect(rules('Measured 2026-10-28 on the box.')).toContain('K3');
    expect(rules('as of October 2026')).toContain('K3');
    expect(rules('run 35696253347 returned twice')).toContain('K3');
    expect(rules('reads `fixtures/runs-2026-09-26.json`')).not.toContain('K3');
  });
  it('K4 finds history and spares the passive "is used to"', () => {
    expect(rules('This used to live in the old harness.')).toContain('K4');
    expect(rules('Raised from 24,576 after the campaign.')).toContain('K4');
    expect(rules('It was previously a parameter.')).toContain('K4');
    expect(rules('The key is used to sign each request.')).not.toContain('K4');
    expect(rules('A conversation that no longer exists.')).not.toContain('K4');
  });
  it('K5 finds issue and pull-request numbers, and allows TODO(#N)', () => {
    expect(rules('The guard refuses it (#2854).')).toContain('K5');
    expect(rules('see PR 726')).toContain('K5');
    expect(rules('https://github.com/o/r/pull/12 has it')).toContain('K5');
    expect(rules('TODO(#3061): use the helper')).not.toContain('K5');
    expect(rules('the colour `#333`')).not.toContain('K5');
  });
  it('K6 finds incident stories, not present-tense behaviour', () => {
    expect(rules('Caught by reading the E2E, not by any suite.')).toContain('K6');
    expect(rules('the import silently failed to apply')).toContain('K6');
    expect(rules('An unknown flag is silently ignored by the tool.')).not.toContain('K6');
    expect(rules('The comment is found by the sentinel it carries.')).not.toContain('K6');
  });
  it('K7 finds orders at a sentence start or addressed to agents', () => {
    expect(rules('NOTE: the id is stable.')).toContain('K7');
    expect(rules('Never cancel a run in progress.')).toContain('K7');
    expect(rules('It is stable. Do not rename it.')).toContain('K7');
    expect(rules('Agents must run the check first.')).toContain('K7');
    expect(rules('never be renamed', 'the id must')).not.toContain('K7');
    expect(rules('the agent never got far enough')).not.toContain('K7');
  });
  it('K8 finds emphasis, not acronyms, identifiers or quoted text', () => {
    expect(rules('This is NOT a cache.')).toContain('K8');
    expect(rules('Reads HTTP and JSON.')).not.toContain('K8');
    expect(rules('Bounded by `MAX_ITERATIONS` and MAX_TURNS.')).not.toContain('K8');
    expect(rules('prints "DONE" when finished')).not.toContain('K8');
  });
  it('K9 finds a to-do with no issue', () => {
    expect(rules('TODO: tidy this')).toContain('K9');
    expect(rules('TODO(#12): tidy this')).not.toContain('K9');
    expect(rules('remove the TODO above')).not.toContain('K9');
  });
  it('openings: a line starts a sentence after a full stop, and mid-line after one', () => {
    expect(openings('never mind', 'ends here.')).toEqual(['never mind']);
    expect(openings('never mind', 'continues')).toEqual([]);
    expect(openings('a. Do this', null)).toEqual(['a. Do this', 'Do this']);
    expect(stripCode('see `x` and https://a.b/c and "Q"')).not.toMatch(/`|https|Q/);
  });
});

describe('judgeFile', () => {
  it('reports K1 with the block it spans, K2, and content rules by line', () => {
    const block = Array.from({ length: 9 }, (_, i) => `// line ${i}`).join('\n');
    const src = `${block}\nexport const a = 1;\n// Measured 2026-10-28.\n`;
    const ids = judgeFile('a.ts', src, CFG).findings.map((f) => [f.id, f.line, f.end]);
    expect(ids).toEqual([
      ['K1', 1, 9],
      ['K2', 1, undefined],
      ['K3', 11, undefined],
    ]);
  });
  it('holds a comment line to 100 columns, unless one unbreakable token is the reason', () => {
    const wide = `// ${'word '.repeat(20)}\nexport const a = 1;\n`;
    const url = `// see https://example.com/${'x'.repeat(80)}\nexport const a = 1;\n`;
    expect(judgeFile('a.ts', wide, CFG).findings.map((f) => f.id)).toEqual(['K10']);
    expect(judgeFile('a.ts', url, CFG).findings).toEqual([]);
    const directive = `/* c8 ignore start -- ${'reason '.repeat(14)}*/\nexport const a = 1;\n`;
    expect(judgeFile('a.ts', directive, CFG).findings.map((f) => f.id)).not.toContain('K10');
  });
  it('holds a JSON $comment to its character ceiling', () => {
    const src = JSON.stringify({ $comment: 'x'.repeat(401) });
    expect(judgeFile('a.json', src, CFG).findings.map((f) => f.id)).toEqual(['K1']);
  });
});

describe('arming and the diff', () => {
  it('parses the new-side line numbers of a zero-context diff', () => {
    const diff = [
      'diff --git a/x.ts b/x.ts',
      '+++ b/x.ts',
      '@@ -1,0 +2,2 @@',
      '@@ -9 +12 @@',
      '+++ /dev/null',
      '@@ -1,3 +0,0 @@',
    ].join('\n');
    expect(parseAddedLines(diff)).toEqual(new Map([['x.ts', new Set([2, 3, 12])]]));
  });
  it('matches areas by path prefix, and `.` as the root files', () => {
    expect(inAreas('scripts/a.mjs', ['scripts'])).toBe(true);
    expect(inAreas('scriptsx/a.mjs', ['scripts'])).toBe(false);
    expect(inAreas('eslint.config.js', ['.'])).toBe(true);
    expect(inAreas('scripts/a.mjs', ['.'])).toBe(false);
  });
  it('takes the pull request base from CI, else origin/main', () => {
    expect(defaultBase({ GITHUB_BASE_REF: 'release' })).toBe('origin/release');
    expect(defaultBase({})).toBe('origin/main');
  });
  it('blocks whole files in an armed area and on added lines; elsewhere it gives notices', () => {
    const file = 'scripts/oracles/check-doc-weight.mjs';
    const ledger = { comments: { blockMaxLines: 1, armedAreas: [] } };
    const quiet = run({ ledger, added: new Map(), paths: [file] });
    expect(quiet.findings).toEqual([]);
    expect(quiet.notices.some((n) => n.id === 'K1')).toBe(true);
    const armed = run({
      ledger: { comments: { ...ledger.comments, armedAreas: ['scripts'] } },
      added: new Map(),
      paths: [file],
    });
    expect(armed.findings.some((f) => f.id === 'K1')).toBe(true);
    const k1 = quiet.notices.find((n) => n.id === 'K1');
    const fresh = run({ ledger, added: new Map([[file, new Set([k1.line])]]), paths: [file] });
    expect(fresh.findings.map((f) => f.id)).toContain('K1');
    const all = run({
      ledger: { comments: { blockMaxLines: 1 } },
      added: new Map(),
      paths: [file],
    });
    expect(all.findings.some((f) => f.id === 'K1')).toBe(true);
    expect(all.notices).toEqual([]);
  });
  it('fails an expired exemption', () => {
    const ledger = {
      comments: {
        exemptions: [{ path: 'nowhere.ts', rule: 'K2', why: 'x', expires: '2000-01-01' }],
      },
    };
    expect(run({ ledger, added: new Map(), paths: ['nowhere.ts'] }).findings[0].msg).toMatch(
      /expired/
    );
  });
});
