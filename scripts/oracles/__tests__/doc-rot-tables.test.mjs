import { describe, it, expect } from 'vitest';
import { tableRaggedErrors, run } from '../check-doc-rot.mjs';

// A `parseMarkdown` result, as the walk hands one over: D14 needs the whole parse, not bare lines.
const doc = (...lines) => ({ lines, fenceLine: lines.map(() => false) });

const fenced = (lines, from, to) => ({
  lines,
  fenceLine: lines.map((_, i) => i >= from && i <= to),
});

describe('D14 — ragged tables', () => {
  it('flags a row with more cells than the header', () => {
    // `| A | B | C |` has four unescaped pipes; D14 counts pipes, so its reports count pipes.
    const errs = tableRaggedErrors(doc('| A | B | C |', '| 1 | 2 | 3 | 4 |'));
    expect(errs).toHaveLength(1);
    expect(errs[0].line).toBe(2);
    expect(errs[0].msg).toMatch(/ragged/);
  });

  it('flags a row with fewer cells than the header', () => {
    const errs = tableRaggedErrors(doc('| A | B | C |', '| 1 | 2 |'));
    expect(errs).toHaveLength(1);
    expect(errs[0].line).toBe(2);
  });

  it('offers a fix that names the header row it is comparing against', () => {
    // `add()` takes a `fix`: the reader needs to know which row is the reference.
    const errs = tableRaggedErrors(doc('prose', '| A | B |', '| 1 |'));
    expect(errs[0].fix).toContain('line 2');
  });
});

describe('D14 — well-formed tables', () => {
  it('returns empty when every row matches the header', () => {
    expect(tableRaggedErrors(doc('| A | B | C |', '| 1 | 2 | 3 |', '| 4 | 5 | 6 |'))).toEqual([]);
  });

  it('returns empty when a cell is empty but the pipe count matches', () => {
    expect(tableRaggedErrors(doc('| A | B | C |', '|   | 2 | 3 |'))).toEqual([]);
  });

  it('returns empty for a header-only table (no data rows)', () => {
    expect(tableRaggedErrors(doc('| A | B | C |'))).toEqual([]);
  });
});

describe('D14 — escaped pipes', () => {
  it('treats \\| as a literal pipe, not a cell boundary', () => {
    expect(
      tableRaggedErrors(doc('| Command | Description |', '| `cmd a \\| b` | Runs a or b |'))
    ).toEqual([]);
  });

  it('ignores \\| but still flags a row whose unescaped-pipe count differs', () => {
    // Five unescaped pipes against the header's three.
    const errs = tableRaggedErrors(doc('| A | B |', '| `x \\| y` | 2 | 3 | 4 |'));
    expect(errs).toHaveLength(1);
  });

  it('counts RAW pipes, not the fence-stripped view', () => {
    // The defect this check was built for lived inside backticks, which `stripped` blanks out.
    expect(tableRaggedErrors(doc('| A | B |', '| `one | two` | 3 |'))).toHaveLength(1);
  });
});

describe('D14 — fenced blocks are examples, not tables', () => {
  it('does not flag a ragged table inside a code fence', () => {
    // The check's own docs show a ragged table; reading bare lines would flag that paragraph.
    const lines = ['| A | B |', '| 1 | 2 |', '```text', '| X | Y | Z |', '| 1 |', '```'];
    expect(tableRaggedErrors(fenced(lines, 2, 5))).toEqual([]);
  });

  it('still flags a ragged table AFTER a fenced one, at the right line', () => {
    const lines = ['```text', '| X | Y |', '| 1 |', '```', '| A | B |', '| 1 | 2 | 3 |'];
    const errs = tableRaggedErrors(fenced(lines, 0, 3));
    expect(errs).toHaveLength(1);
    expect(errs[0].line).toBe(6);
  });

  it('a fenced line is not a row, so it cannot join the tables on either side', () => {
    // A filter that spliced fenced lines out would compare rows across the gap.
    const lines = [
      '| A | B |',
      '| 1 | 2 |',
      '```text',
      '| ignored |',
      '```',
      '| A | B | C |',
      '| 1 | 2 | 3 |',
    ];
    expect(tableRaggedErrors(fenced(lines, 2, 4))).toEqual([]);
  });
});

describe('D14 — the signature refuses a fence-blind call', () => {
  it('throws on a bare { lines } call rather than going fence-blind', () => {
    // Omitting `fenceLine` must throw, not read every line as unfenced.
    const lines = ['prose', '```text', '| A | B |', '| x | y | z |', '```', 'more'];
    expect(() => tableRaggedErrors({ lines })).toThrow(/parseMarkdown result/);
  });

  it('names the fix in the message, since the caller is the thing that is wrong', () => {
    expect(() => tableRaggedErrors({ lines: [] })).toThrow(/pass \{ lines, fenceLine \}/);
  });

  it('and with the flags supplied, that same input is correctly clean', () => {
    const lines = ['prose', '```text', '| A | B |', '| x | y | z |', '```', 'more'];
    expect(tableRaggedErrors(fenced(lines, 1, 4))).toEqual([]);
  });
});

describe('D14 — no tables', () => {
  it('returns empty for a file with no table at all', () => {
    expect(tableRaggedErrors(doc('# Heading', '', 'Just prose.'))).toEqual([]);
  });
});

describe('D14 — walk integration (real repo)', () => {
  it('the dispatch is wired into run() and the tracked repo reads clean', () => {
    // The worked example in `docs/oracles.md` is a ragged table in a fence: fails without the skip.
    const { findings } = run({ only: 'D14' });
    expect(findings).toEqual([]);
  });
});
