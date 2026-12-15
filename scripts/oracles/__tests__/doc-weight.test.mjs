import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EMPTY_TREE } from '../../lib/merge-base.mjs';
import {
  CEILINGS,
  DEFAULT_HEADROOM,
  DUPLICATE_MIN_SHARED,
  FRAGMENT_MIN,
  SHINGLE_WORDS,
  NOTICE_FRACTION,
  nearCeiling,
  ceilingFor,
  classify,
  defaultBase,
  l1Status,
  linkTargets,
  reachableDocs,
  run,
  unfenced,
  areaCeiling,
  areaOf,
  areaSlack,
  areaStatus,
  isFragment,
  isPlan,
  measurementLines,
  shingles,
} from '../check-doc-weight.mjs';

const CTX = {
  wsRoots: ['lab/ui', 'packages/shared', 'workers/ai-worker'],
  alwaysLoaded: new Set(['AGENTS.md']),
};

describe('unfenced', () => {
  it('blanks fenced regions while preserving line numbering', () => {
    const src = ['a', '```sh', '## Changelog', '```', 'b'].join('\n');
    const out = unfenced(src);
    expect(out).toHaveLength(5);
    expect(out[2]).toBe('');
    expect(out[4]).toBe('b');
  });
  it('lets a doc quote what it forbids — the reason L5 reads the unfenced view', () => {
    const src = ['```text', '## Changelog', '```'].join('\n');
    expect(unfenced(src).join('')).toBe('');
  });
});

describe('linkTargets', () => {
  it('keeps relative targets and drops absolute ones', () => {
    const src = '[a](./docs/x.md) [b](https://e.com) [c](mailto:a@b.c) [d](../y.md#frag)';
    expect(linkTargets(src)).toEqual(['./docs/x.md', '../y.md']);
  });
  it('ignores links inside a fence', () => {
    expect(linkTargets(['```', '[a](./x.md)', '```'].join('\n'))).toEqual([]);
  });
});

describe('classify', () => {
  it('leaves always-loaded files to D13 and generated files to their generator', () => {
    expect(classify('AGENTS.md', CTX)).toBe('always');
    expect(classify('.claude/skills/merge/SKILL.md', CTX)).toBe('generated');
  });
  it('treats a workspace README and a SKILL.md as whole-read', () => {
    expect(classify('lab/ui/README.md', CTX)).toBe('whole');
    expect(classify('workers/ai-worker/README.md', CTX)).toBe('whole');
    expect(classify('.agents/skills/merge/SKILL.md', CTX)).toBe('whole');
    expect(classify('SECURITY.md', CTX)).toBe('whole');
  });
  it('treats everything else, including a workspace docs/ file, as reference', () => {
    expect(classify('docs/CI_CD.md', CTX)).toBe('reference');
    expect(classify('packages/shared/docs/queue-system.md', CTX)).toBe('reference');
    expect(classify('lab/ui/eval/README.md', CTX)).toBe('reference');
  });
  it('prices a whole-read file more tightly than a reference one', () => {
    expect(ceilingFor('whole')).toBe(CEILINGS.WHOLE_READ_MAX);
    expect(ceilingFor('reference')).toBe(CEILINGS.REFERENCE_MAX);
    expect(ceilingFor('whole')).toBeLessThan(ceilingFor('reference'));
  });
});

describe('reachableDocs', () => {
  const tracked = new Set([
    'ws/README.md',
    'ws/docs/README.md',
    'ws/docs/a.md',
    'ws/docs/orphan.md',
  ]);
  const files = {
    'ws/README.md': 'see [docs](./docs/)',
    'ws/docs/README.md': '[a](./a.md)',
    'ws/docs/a.md': 'no links',
    'ws/docs/orphan.md': 'nobody links me',
  };
  it('follows a link to a DIRECTORY through that directory README, transitively', () => {
    const reached = reachableDocs('ws', tracked, (f) => files[f]);
    expect(reached.has('ws/docs/README.md')).toBe(true);
    expect(reached.has('ws/docs/a.md')).toBe(true);
  });
  it('does not reach an unlinked file — the copy that rots', () => {
    expect(reachableDocs('ws', tracked, (f) => files[f]).has('ws/docs/orphan.md')).toBe(false);
  });
  it('terminates on a link cycle', () => {
    const cyc = new Set(['ws/README.md', 'ws/docs/x.md', 'ws/docs/y.md']);
    const src = {
      'ws/README.md': '[x](./docs/x.md)',
      'ws/docs/x.md': '[y](./y.md)',
      'ws/docs/y.md': '[x](./x.md)',
    };
    expect(reachableDocs('ws', cyc, (f) => src[f]).has('ws/docs/y.md')).toBe(true);
  });
});

const led = (exemptions, extra = {}) => ({
  alwaysLoaded: [],
  weight: {
    armed: ['L1', 'L2', 'L5', 'L6'],
    exemptions,
    ...extra,
  },
});
const future = '2099-01-01';
// Growth is measured from HEAD, so no test depends on where origin/main is.
const AT_HEAD = { base: 'HEAD' };
const ids = (r, id) => r.findings.filter((f) => f.id === id);

describe('the ledger re-proves itself', () => {
  it('fails an exemption naming a file that is not tracked', () => {
    const r = run({
      ...AT_HEAD,
      only: 'L1',
      ledger: led([
        {
          path: 'docs/does-not-exist.md',
          rule: 'L1',
          measured: '2026-09-22',
          expires: future,
          why: 'x',
        },
      ]),
    });
    expect(r.findings.some((f) => f.msg.includes('not a tracked file'))).toBe(true);
  });

  it('fails an expired exemption', () => {
    const r = run({
      ...AT_HEAD,
      only: 'L1',
      ledger: led([
        {
          path: 'lab/ui/docs/invariants.md',
          rule: 'L1',
          maxBytes: 999999,
          measured: '2026-09-22',
          expires: '2020-01-01',
          why: 'x',
        },
      ]),
    });
    expect(r.findings.some((f) => f.msg.includes('expired on 2020-01-01'))).toBe(true);
  });

  it('fails an exemption that is missing why/measured/expires', () => {
    const r = run({
      ...AT_HEAD,
      only: 'L1',
      ledger: led([{ path: 'lab/ui/docs/invariants.md', rule: 'L1', maxBytes: 999999 }]),
    });
    expect(r.findings.some((f) => f.msg.includes('needs `why`'))).toBe(true);
  });

  // The drain. Without this the list settles instead of shrinking.
  it('fails an exemption for a file that is now UNDER budget', () => {
    const r = run({
      ...AT_HEAD,
      only: 'L1',
      ledger: led([
        {
          path: 'README.md',
          rule: 'L1',
          maxBytes: 999999,
          measured: '2026-09-22',
          expires: future,
          why: 'x',
        },
      ]),
    });
    expect(r.findings.some((f) => f.msg.includes('no longer matches anything'))).toBe(true);
  });

  it('rejects an exemption naming a rule that does not exist', () => {
    const r = run({
      ...AT_HEAD,
      only: 'L1',
      ledger: led([
        { path: 'README.md', rule: 'L99', measured: '2026-09-22', expires: future, why: 'x' },
      ]),
    });
    expect(r.findings.some((f) => f.msg.includes('unknown rule'))).toBe(true);
  });
});

describe('arming', () => {
  // Proved on L11 at a zero-line ceiling: the tree's docs still carry the dated
  // figures their rules rest on, so some file always trips it.
  const tight = (armed) => led([], { armed, measurementMaxLines: 0 });
  it('routes an unarmed rule to notices, where it cannot block a push', () => {
    const r = run({ only: 'L11', ledger: tight(['L2']) });
    expect(ids(r, 'L11')).toHaveLength(0);
    expect(r.notices.some((n) => n.id === 'L11')).toBe(true);
  });
  it('blocks on the same rule once it is armed', () => {
    const r = run({ only: 'L11', ledger: tight(['L11']) });
    expect(ids(r, 'L11').length).toBeGreaterThan(0);
  });
});

describe('l1Status — the L1 verdict, proven with synthetic numbers', () => {
  const cap = 1000;
  const ex = (maxBytes) => ({ path: 'x.md', rule: 'L1', maxBytes });
  it('is under for a file at or below its ceiling, exemption or not', () => {
    expect(l1Status(cap, cap, null)).toBe('under');
    expect(l1Status(1, cap, ex(5000))).toBe('under');
  });
  it('is over for a file past its ceiling with no exemption', () => {
    expect(l1Status(cap + 1, cap, null)).toBe('over');
    expect(l1Status(cap + 1, cap, undefined)).toBe('over');
  });
  it('is exempt for a file past its ceiling and within its own ratchet', () => {
    expect(l1Status(1500, cap, ex(1500))).toBe('exempt');
    expect(l1Status(1500, cap, { path: 'x.md', rule: 'L1' })).toBe('exempt');
  });
  // An exemption is a ceiling, not a licence.
  it('is ratchet for a file that has grown past its own exemption', () => {
    expect(l1Status(1501, cap, ex(1500))).toBe('ratchet');
  });
});

// Two PRs that each fit merge one after the other; the headroom is what the second one spends.
describe('l1Status headroom — what a change that grows a file must leave', () => {
  const cap = 1000;
  const share = 0.05;
  it('is tight for a file this change grew into the last share of its budget', () => {
    expect(l1Status(951, cap, null, { base: 900, share })).toBe('tight');
    expect(l1Status(cap, cap, null, { base: 0, share })).toBe('tight');
  });
  it('is under for a grown file that leaves the share', () => {
    expect(l1Status(950, cap, null, { base: 900, share })).toBe('under');
  });
  // An unrelated PR is never blocked by a file it did not grow, however full that file is.
  it('is under for a file this change did not grow, whatever its share', () => {
    expect(l1Status(cap, cap, null, { base: cap, share })).toBe('under');
    expect(l1Status(990, cap, null, { base: 995, share })).toBe('under');
    expect(l1Status(990, cap, null)).toBe('under');
  });
  it('leaves a file past its ceiling to the budget and its exemption', () => {
    expect(l1Status(cap + 1, cap, null, { base: 0, share })).toBe('over');
    const ex = { path: 'x.md', rule: 'L1', maxBytes: 1500 };
    expect(l1Status(1500, cap, ex, { base: 0, share })).toBe('exempt');
  });
});

describe('the notice band', () => {
  // Proven with synthetic numbers, never by asserting a file in the tree sits in the band:
  // a raised ceiling would empty the band and break the assertion.
  it('warns inside the band and stays silent below it', () => {
    const cap = 1000;
    expect(nearCeiling(cap, cap)).toBe(true);
    expect(nearCeiling(Math.ceil(cap * NOTICE_FRACTION) + 1, cap)).toBe(true);
    expect(nearCeiling(Math.floor(cap * NOTICE_FRACTION), cap)).toBe(false);
    expect(nearCeiling(1, cap)).toBe(false);
  });

  it('is not a failure — a file over the ceiling is out of the band entirely', () => {
    expect(nearCeiling(1001, 1000)).toBe(false);
  });

  it('gives every notice it emits a headroom figure and a padding share', () => {
    const r = run({ ...AT_HEAD, only: 'L1' });
    for (const n of r.notices.filter((x) => x.kind === 'near')) {
      expect(n.id).toBe('L1');
      expect(n.msg).toMatch(/% of its \d+-byte/);
      expect(n.fix).toMatch(/table-alignment padding/);
    }
  });

  it('never routes a near-ceiling file into the findings', () => {
    const r = run({ ...AT_HEAD, only: 'L1' });
    const near = new Set(r.notices.filter((x) => x.kind === 'near').map((x) => x.file));
    for (const f of r.findings) expect(near.has(f.file)).toBe(false);
  });
});

describe('areaOf — what L7 sums a file into', () => {
  const ws = ['lab/ui', 'packages/shared', 'packages/shared-extra'];
  it('picks the deepest workspace root above a file', () => {
    expect(areaOf('lab/ui/docs/forge.md', ws)).toBe('lab/ui');
    expect(areaOf('packages/shared/README.md', ws)).toBe('packages/shared');
    expect(areaOf('packages/shared-extra/docs/a.md', ws)).toBe('packages/shared-extra');
  });
  it('falls back to the top-level directory, then to `.` for a root file', () => {
    expect(areaOf('docs/CI_CD.md', ws)).toBe('docs');
    expect(areaOf('.agents/skills/merge/SKILL.md', ws)).toBe('.agents');
    expect(areaOf('SECURITY.md', ws)).toBe('.');
  });
});

describe('areaStatus — the L7 verdict, proven with synthetic numbers', () => {
  const entry = { maxBytes: 100_000, maxFiles: 10 };
  it('is missing for an area with no ledger entry', () => {
    expect(areaStatus({ bytes: 1, files: 1 }, undefined)).toBe('missing');
  });
  it('is over when either bytes or files pass the ceiling', () => {
    expect(areaStatus({ bytes: 100_001, files: 10 }, entry)).toBe('over');
    expect(areaStatus({ bytes: 90_000, files: 11 }, entry)).toBe('over');
  });
  // Splitting inside an area keeps its bytes and adds a file, so it lands here.
  it('fails a split: the same bytes in one more file', () => {
    expect(areaStatus({ bytes: 99_000, files: 11 }, { maxBytes: 100_000, maxFiles: 10 })).toBe(
      'over'
    );
  });
  // The spare file a growing change must leave is not stale, or merging it would turn main red.
  it('is stale once more files are gone than the spare, or the area shrank past twice its slack', () => {
    const spare = DEFAULT_HEADROOM.spareFiles;
    expect(areaStatus({ bytes: 99_000, files: 10 - spare }, entry)).toBe('ok');
    expect(areaStatus({ bytes: 99_000, files: 9 - spare }, entry)).toBe('stale');
    const bytes = 80_000;
    expect(entry.maxBytes - bytes).toBeGreaterThan(2 * areaSlack(bytes));
    expect(areaStatus({ bytes, files: 10 }, entry)).toBe('stale');
  });
  it('is ok inside the slack', () => {
    expect(areaStatus({ bytes: 95_000, files: 10 }, entry)).toBe('ok');
  });
  it('seeds a ceiling that the measured area passes and that is not stale', () => {
    for (const bytes of [10, 50_000, 1_000_000]) {
      const seeded = { maxBytes: areaCeiling(bytes), maxFiles: 3 };
      expect(seeded.maxBytes % 1024).toBe(0);
      expect(areaStatus({ bytes, files: 3 }, seeded)).toBe('ok');
    }
  });
});

describe('areaStatus headroom — what a change that grows an area must leave', () => {
  const entry = { maxBytes: 100_000, maxFiles: 10 };
  const grew = (bytes, files) => ({ base: { bytes, files }, share: 0.03, spareFiles: 1 });
  it('is tight when this change grew the area into the last share of its byte ceiling', () => {
    expect(areaStatus({ bytes: 97_001, files: 9 }, entry, grew(96_000, 9))).toBe('tight');
    expect(areaStatus({ bytes: 97_000, files: 9 }, entry, grew(96_000, 9))).toBe('ok');
  });
  it('is tight when this change added a file and left no spare', () => {
    expect(areaStatus({ bytes: 95_000, files: 10 }, entry, grew(95_000, 9))).toBe('tight');
    expect(areaStatus({ bytes: 95_000, files: 9 }, entry, grew(95_000, 8))).toBe('ok');
  });
  it('is ok for an area this change did not grow, however close to its ceiling', () => {
    expect(areaStatus({ bytes: 99_999, files: 10 }, entry, grew(99_999, 10))).toBe('ok');
    expect(areaStatus({ bytes: 99_000, files: 10 }, entry, grew(99_500, 11))).toBe('ok');
  });
  it('is over, not tight, past the ceiling itself', () => {
    expect(areaStatus({ bytes: 100_001, files: 10 }, entry, grew(0, 0))).toBe('over');
  });
  // A seed has to pass the change that writes it, or copying the printed line in would fail.
  it('seeds a ceiling that the growing change which created the area passes', () => {
    const h = {
      base: { bytes: 0, files: 0 },
      share: DEFAULT_HEADROOM.area,
      spareFiles: DEFAULT_HEADROOM.spareFiles,
    };
    for (const bytes of [10, 50_000, 80_000, 1_000_000]) {
      const seeded = { maxBytes: areaCeiling(bytes), maxFiles: 3 + h.spareFiles };
      expect(areaStatus({ bytes, files: 3 }, seeded, h)).toBe('ok');
    }
  });
});

describe('isFragment and isPlan', () => {
  it('flags a small docs/ file, never a README or a file outside docs/', () => {
    expect(isFragment('ws/docs/tiny.md', FRAGMENT_MIN - 1)).toBe(true);
    expect(isFragment('docs/tiny.md', 10)).toBe(true);
    expect(isFragment('ws/docs/tiny.md', FRAGMENT_MIN)).toBe(false);
    expect(isFragment('ws/docs/README.md', 10)).toBe(false);
    expect(isFragment('ws/README.md', 10)).toBe(false);
  });
  it('recognises a file under any plans/ directory', () => {
    expect(isPlan('docs/plans/x.md')).toBe(true);
    expect(isPlan('lab/ui/plans/x.md')).toBe(true);
    expect(isPlan('docs/planning.md')).toBe(false);
  });
});

describe('shingles — what L10 compares', () => {
  const para = Array.from({ length: SHINGLE_WORDS + 2 }, (_, i) => `w${i}`).join(' ');
  it('yields one shingle per window of consecutive prose words', () => {
    expect(shingles(para).size).toBe(3);
  });
  it('normalises case, emphasis and link targets', () => {
    const a = shingles(para);
    const b = shingles(`**W0** [w1](./x.md) ${para.split(' ').slice(2).join(' ')}`);
    expect([...a.keys()]).toEqual([...b.keys()]);
  });
  it('lets a heading, a table or a fence break a run', () => {
    const half = Math.ceil(SHINGLE_WORDS / 2);
    const words = para.split(' ');
    for (const sep of ['## h', '| a | b |', '```\nquoted\n```']) {
      const src = `${words.slice(0, half).join(' ')}\n${sep}\n${words.slice(half).join(' ')}`;
      expect(shingles(src).size).toBe(0);
    }
  });
  it('takes a copied paragraph to the threshold, not a stock phrase', () => {
    const copied = Array.from(
      { length: SHINGLE_WORDS + DUPLICATE_MIN_SHARED - 1 },
      (_, i) => `x${i}`
    );
    expect(shingles(copied.join(' ')).size).toBe(DUPLICATE_MIN_SHARED);
  });
});

describe('measurementLines — what L11 counts', () => {
  it('counts lines carrying a date or a CI run id, outside fences', () => {
    const src = [
      'measured 2026-10-02 on a laptop',
      'run 36249993884 failed',
      'https://github.com/o/r/actions/runs/123',
      'no figure here',
      '```',
      '2026-10-02 in a fence',
      '```',
    ].join('\n');
    expect(measurementLines(src)).toBe(3);
  });
});

describe('L7 against the ledger', () => {
  const areas = (map) => led([], { armed: ['L7'], areas: map });
  it('fails every area with no entry, and prints the entry to add', () => {
    const r = run({ ...AT_HEAD, only: 'L7', ledger: areas({}) });
    expect(ids(r, 'L7').length).toBeGreaterThan(10);
    expect(ids(r, 'L7').every((f) => /"maxBytes": \d+, "maxFiles": \d+/.test(f.fix))).toBe(true);
  });
  it('fails an entry for an area that holds no docs', () => {
    const r = run({
      ...AT_HEAD,
      only: 'L7',
      ledger: areas({ 'no-such-area': { maxBytes: 1, maxFiles: 1 } }),
    });
    expect(
      ids(r, 'L7').some((f) => f.msg.includes('`no-such-area` has a ceiling and no docs'))
    ).toBe(true);
  });
});

describe('L7 lowering an entry', () => {
  // An area that only lost a file must not be handed a higher byte cap by its own fix text.
  it('never suggests raising maxBytes for an area that shrank', () => {
    const now = run({ ...AT_HEAD, only: 'L7' });
    const [area, stat] = [...now.areas].find(([a]) => a === 'docs');
    const areas = Object.fromEntries(
      [...now.areas].map(([a, s]) => [a, { maxBytes: areaCeiling(s.bytes), maxFiles: s.files }])
    );
    areas[area] = { maxBytes: stat.bytes, maxFiles: stat.files + 1 + DEFAULT_HEADROOM.spareFiles };
    const r = run({ ...AT_HEAD, only: 'L7', ledger: led([], { armed: ['L7'], areas }) });
    const f = ids(r, 'L7').find((x) => x.file === `${area}/`);
    expect(f.fix).toContain(`"maxBytes": ${stat.bytes}, "maxFiles": ${stat.files}`);
  });
});

describe('defaultBase — what a change grew from', () => {
  it('is the pull request base in CI and origin/main elsewhere', () => {
    expect(defaultBase({ GITHUB_BASE_REF: 'release' })).toBe('origin/release');
    expect(defaultBase({})).toBe('origin/main');
  });
});

describe('headroom against the tree, with a synthetic base', () => {
  const now = run({ ...AT_HEAD, only: 'L7' });
  const bytesNow = new Map([...now.sizes].map(([f, s]) => [f, s.bytes]));
  const seeded = Object.fromEntries(
    [...now.areas].map(([a, s]) => [a, { maxBytes: areaCeiling(s.bytes), maxFiles: s.files }])
  );
  const [file] = [...now.sizes].find(([f]) => f === 'docs/oracles.md');
  // The committed ledger, so the files it excludes or always loads are priced as the real run does.
  const committed = JSON.parse(
    readFileSync(new URL('../../../config/doc-oracle.json', import.meta.url), 'utf8')
  );
  const ledger = (armed, areas, headroom) => ({
    ...committed,
    weight: { ...committed.weight, armed, areas, headroom },
  });
  // A share of 1 leaves no room at all, so whatever this change grew is what fails.
  const strict = (rules) => ledger(rules, seeded, { file: 1, area: 1, spareFiles: 1 });

  it('fails only the file a change grew, and names the size to trim it to', () => {
    const baseSizes = new Map(bytesNow).set(file, 0);
    const r = run({ only: 'L1', ledger: strict(['L1']), baseSizes });
    expect(ids(r, 'L1').map((f) => f.file)).toEqual([file]);
    expect(ids(r, 'L1')[0].msg).toMatch(/grew/);
    expect(r.notices.some((n) => n.kind === 'near' && n.file === file)).toBe(false);
  });
  it('fails only the area a change grew in bytes, and prints a raised entry that passes', () => {
    const baseSizes = new Map(bytesNow).set(file, 0);
    const r = run({ only: 'L7', ledger: strict(['L7']), baseSizes });
    expect(ids(r, 'L7').map((f) => f.file)).toEqual(['docs/']);
    expect(ids(r, 'L7')[0].fix).toMatch(/"maxBytes": \d+, "maxFiles": \d+/);
  });
  it('fails the area a change added a file to until its entry leaves a spare', () => {
    const baseSizes = new Map(bytesNow);
    baseSizes.delete(file);
    const roomy = { file: 0, area: 0, spareFiles: 1 };
    const tight = run({
      only: 'L7',
      ledger: ledger(['L7'], seeded, roomy),
      baseSizes,
    });
    const docs = now.areas.get('docs');
    expect(ids(tight, 'L7').map((f) => f.file)).toEqual(['docs/']);
    expect(ids(tight, 'L7')[0].fix).toContain(`"maxFiles": ${docs.files + 1}`);
    const spared = { ...seeded, docs: { ...seeded.docs, maxFiles: docs.files + 1 } };
    const ok = run({
      only: 'L7',
      ledger: ledger(['L7'], spared, roomy),
      baseSizes,
    });
    expect(ids(ok, 'L7')).toEqual([]);
  });
  it('fails nothing a change did not grow, however strict the share', () => {
    const r = run({ ledger: strict(['L1', 'L7']), baseSizes: bytesNow });
    expect([...ids(r, 'L1'), ...ids(r, 'L7')]).toEqual([]);
  });
});

describe('the walk against this repository', () => {
  // One walk, shared: each is a git ls-files plus three git greps, and four of
  // them was enough extra load to time out a neighbouring suite's cleanup hook.
  const r = run(AT_HEAD);

  it('reads every tracked markdown file and returns well-formed findings', () => {
    expect(r.docs.length).toBeGreaterThan(50);
    for (const f of [...r.findings, ...r.notices]) {
      expect(f.file).toBeTruthy();
      expect(Number.isInteger(f.line)).toBe(true);
      expect(f.msg).toBeTruthy();
    }
  });

  it('holds the committed ledger to the shape the drain rules need', () => {
    for (const e of r.exemptions) {
      expect(e.why, `${e.path} needs a why`).toBeTruthy();
      expect(e.measured).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(e.expires).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('is green on the committed tree — every violation is a dated exemption', () => {
    expect(r.findings).toEqual([]);
  });

  it('runs one rule under --only', () => {
    expect(run({ only: 'L5' }).findings.every((f) => f.id === 'L5')).toBe(true);
  });
});

describe('a first push', () => {
  it('is held to the budgets alone: against the empty tree nothing reads as grown', () => {
    const atHead = run({ ...AT_HEAD, only: 'L7' }).findings;
    expect(run({ base: EMPTY_TREE, only: 'L7' }).findings).toEqual(atHead);
  });
});
