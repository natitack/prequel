import { describe, expect, it } from 'vitest';

import {
  auditExitCode,
  buildAuditReport,
  checksTap,
  DEFAULT_BASE,
  findingsFromResult,
  formatFinding,
  formatSummaryLine,
  parseAuditArgs,
  passLabel,
  PASSES,
  summarizeAuditReport,
  waitForServer,
  type AuditReport,
  type SubjectFailure,
} from '../src/audit-report';
import { MAX_RECORD_HEIGHT } from '../src/height-check';

const OPTS = { width: 390, minTap: 44, maxRecordHeight: MAX_RECORD_HEIGHT };

const el = (over: Partial<{ tag: string; cls: string; loc: string; text: string }> = {}) => ({
  tag: 'button',
  cls: 'h-8 px-2',
  loc: '/repo/lab/ui/previews/Button.tsx:16:5',
  text: 'Save',
  ...over,
});

describe('parseAuditArgs', () => {
  it('defaults to every pass, light mode, the lab port, no report and a failing exit', () => {
    expect(parseAuditArgs([])).toEqual({
      base: DEFAULT_BASE,
      only: '',
      mode: 'light',
      passes: PASSES,
      json: null,
      summary: null,
      wait: 0,
      reportOnly: false,
    });
  });

  it('reads the flags the README documents, and the ones CI passes', () => {
    const args = parseAuditArgs([
      '--',
      '--only',
      'Button',
      '--mode',
      'dark',
      '--width',
      '768',
      '--json',
      'out.json',
      '--summary',
      'summary.md',
      '--wait',
      '90',
      '--report-only',
    ]);
    expect(args).toMatchObject({
      only: 'Button',
      mode: 'dark',
      passes: [{ width: 768 }],
      json: 'out.json',
      summary: 'summary.md',
      wait: 90,
      reportOnly: true,
    });
  });

  it('refuses a file flag with no path rather than writing to a file named after the next flag', () => {
    expect(() => parseAuditArgs(['--json', '--mode', 'dark'])).toThrow('--json needs a file path');
    expect(() => parseAuditArgs(['--summary'])).toThrow('--summary needs a file path');
  });

  it('refuses a flag it does not know, so a typo cannot silently run the default audit', () => {
    expect(() => parseAuditArgs(['--repot-only'])).toThrow('unknown flag --repot-only');
  });

  it('refuses a --wait that is not a number', () => {
    expect(() => parseAuditArgs(['--wait', 'soon'])).toThrow('--wait needs a number');
  });
});

describe('passes', () => {
  it('runs three mouse widths and a touch tablet past md', () => {
    expect(PASSES).toEqual([
      { width: 390 },
      { width: 768 },
      { width: 1280 },
      { width: 1024, touch: true },
    ]);
  });

  it('labels a pass by its width, and a touch pass as touch', () => {
    expect(passLabel({ width: 768 })).toBe('768px');
    expect(passLabel({ width: 1024, touch: true })).toBe('1024px touch');
  });

  it('checks taps below md, and at any width under a touch pointer', () => {
    expect(checksTap({ width: 390 }, 768)).toBe(true);
    expect(checksTap({ width: 768 }, 768)).toBe(false);
    expect(checksTap({ width: 1280 }, 768)).toBe(false);
    expect(checksTap({ width: 1024, touch: true }, 768)).toBe(true);
  });
});

describe('findingsFromResult — the printed output is unchanged', () => {
  it('prints an overflow with its first three culprits', () => {
    const culprits = [1, 2, 3, 4].map((i) => ({
      ...el({ tag: 'div', cls: `w-${i}` }),
      right: 400 + i,
    }));
    const [finding] = findingsFromResult({ overflowBy: 12, culprits }, OPTS);
    expect(finding?.check).toBe('overflow');
    expect(formatFinding(finding!)).toBe(
      'horizontal scroll: document is 12px wider than the viewport\n' +
        '      div.w-1 → 401px  /repo/lab/ui/previews/Button.tsx:16:5\n' +
        '      div.w-2 → 402px  /repo/lab/ui/previews/Button.tsx:16:5\n' +
        '      div.w-3 → 403px  /repo/lab/ui/previews/Button.tsx:16:5'
    );
  });

  it('says so when every overflow candidate is clipped', () => {
    const [finding] = findingsFromResult({ overflowBy: 5, culprits: [] }, OPTS);
    expect(formatFinding(finding!)).toBe(
      'horizontal scroll: document is 5px wider than the viewport\n' +
        '      (every candidate sits under a clipping ancestor)'
    );
  });

  it('ignores a one-pixel overflow, which is rounding', () => {
    expect(findingsFromResult({ overflowBy: 1, culprits: [] }, OPTS)).toEqual([]);
  });

  it('prints a small tap target with its classes and source location', () => {
    const [finding] = findingsFromResult({ small: [{ ...el(), height: 32 }] }, OPTS);
    expect(finding?.check).toBe('tap');
    expect(formatFinding(finding!)).toBe(
      'tap target 32px < 44px: button "Save"\n' +
        '      h-8 px-2\n' +
        '      /repo/lab/ui/previews/Button.tsx:16:5'
    );
  });

  it('prints a text-less tap target without an empty quote', () => {
    const [finding] = findingsFromResult({ small: [{ ...el({ text: '' }), height: 24 }] }, OPTS);
    expect(finding?.message).toBe('tap target 24px < 44px: button');
  });

  it('prints a nested landmark with where it came from', () => {
    const [finding] = findingsFromResult({ mains: [el({ tag: 'main' })] }, OPTS);
    expect(finding?.check).toBe('landmark');
    expect(formatFinding(finding!)).toBe(
      'subject renders its own <main> — the shell already supplies the landmark\n' +
        '      /repo/lab/ui/previews/Button.tsx:16:5'
    );
  });

  it('applies the record-row ceiling at 390px only', () => {
    const tall = { recordHeights: [{ height: 194 }, { height: 44 }] };
    expect(findingsFromResult(tall, OPTS)).toEqual([
      { check: 'ceiling', message: 'record row 194px exceeds the 52px ceiling (viewport 390px)' },
    ]);
    expect(findingsFromResult(tall, { ...OPTS, width: 768 })).toEqual([]);
  });

  it('reports a fatal collect result and nothing else', () => {
    expect(
      findingsFromResult({ fatal: 'no [data-lab-ready] in the document', overflowBy: 9 }, OPTS)
    ).toEqual([{ check: 'render', message: 'no [data-lab-ready] in the document' }]);
  });
});

const tap = {
  check: 'tap' as const,
  message: 'tap target 32px < 44px: button',
  detail: ['h-8', 'x.tsx:1:1'],
};

const failure: SubjectFailure = {
  name: 'Button',
  passes: [
    { pass: { width: 390 }, found: [tap] },
    { pass: { width: 1024, touch: true }, found: [tap] },
  ],
};

const report = (over: Partial<Parameters<typeof buildAuditReport>[0]> = {}): AuditReport =>
  buildAuditReport({
    base: DEFAULT_BASE,
    mode: 'light',
    passes: PASSES,
    subjects: ['Alert', 'Button'],
    audited: 8,
    broken: 0,
    failures: [],
    suppressions: [],
    ...over,
  });

describe('buildAuditReport', () => {
  it('carries the surface counts, the honoured suppressions and the per-subject findings', () => {
    const suppression = { subject: 'IconButton', check: 'tap', reason: 'a 24px button ON PURPOSE' };
    const r = report({ failures: [failure], suppressions: [suppression] });
    expect(r.version).toBe(2);
    expect(r.passes).toEqual(PASSES);
    expect(r.counts).toEqual({
      subjects: 2,
      surfaces: 8,
      audited: 8,
      didNotRender: 0,
      withFindings: 1,
    });
    expect(r.suppressions).toEqual([suppression]);
    expect(r.failures).toEqual([
      {
        subject: 'Button',
        passes: [
          { width: 390, findings: [tap] },
          { width: 1024, touch: true, findings: [tap] },
        ],
      },
    ]);
    // It is the file CI uploads, so it has to survive the trip through JSON.
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });

  it('closes with a summary line that names every pass', () => {
    expect(formatSummaryLine(report({ failures: [failure], broken: 1 }))).toBe(
      '[audit] 8/8 surfaces at 390px, 768px, 1280px, 1024px touch, mode=light — 1 subject(s) with findings, 1 that did not render'
    );
  });
});

describe('auditExitCode', () => {
  it('is 0 clean and 1 with findings', () => {
    expect(auditExitCode(report(), { reportOnly: false })).toBe(0);
    expect(auditExitCode(report({ failures: [failure] }), { reportOnly: false })).toBe(1);
  });

  it('is 0 with findings under --report-only, which is how CI runs it', () => {
    expect(auditExitCode(report({ failures: [failure] }), { reportOnly: true })).toBe(0);
  });

  it('is 2 when nothing could be audited, even under --report-only', () => {
    expect(auditExitCode(report({ subjects: [] }), { reportOnly: true })).toBe(2);
    expect(auditExitCode(report({ broken: 8, failures: [failure] }), { reportOnly: true })).toBe(2);
  });

  it('is not 2 when only some surfaces failed to render', () => {
    expect(auditExitCode(report({ broken: 1, failures: [failure] }), { reportOnly: true })).toBe(0);
  });
});

describe('summarizeAuditReport', () => {
  it('tabulates the findings and lists the suppressions', () => {
    const md = summarizeAuditReport(
      report({
        failures: [failure],
        suppressions: [{ subject: 'IconButton', check: 'tap', reason: 'on | purpose' }],
      })
    );
    expect(md).toContain('8/8 surfaces at 390px, 768px, 1280px, 1024px touch, mode=light');
    expect(md).toContain('| Subject | Pass | Check | Finding |');
    expect(md).toContain('| Button | 390px | tap | tap target 32px < 44px: button h-8 x.tsx:1:1 |');
    expect(md).toContain(
      '| Button | 1024px touch | tap | tap target 32px < 44px: button h-8 x.tsx:1:1 |'
    );
    expect(md).toContain('- IconButton: tap — on \\| purpose');
  });

  it('escapes a backslash, so one before a pipe cannot end the cell', () => {
    const md = summarizeAuditReport(
      report({ suppressions: [{ subject: 'X', check: 'tap', reason: 'a\\|b' }] })
    );
    expect(md).toContain('- X: tap — a\\\\\\|b');
  });

  it('caps the table and points at the JSON for the rest', () => {
    const many: SubjectFailure = {
      name: 'Big',
      passes: [
        {
          pass: { width: 390 },
          found: Array.from({ length: 60 }, (_, i) => ({
            check: 'console' as const,
            message: `m${i}`,
          })),
        },
      ],
    };
    const md = summarizeAuditReport(report({ failures: [many] }));
    expect(md.split('\n').filter((l) => l.startsWith('| Big |'))).toHaveLength(50);
    expect(md).toContain('…and 10 more; the JSON report has every one.');
  });

  it('carries no table when the run is clean', () => {
    expect(summarizeAuditReport(report())).not.toContain('| Subject |');
  });
});

describe('waitForServer', () => {
  const clock = () => {
    let t = 0;
    return { now: () => t, sleep: async (ms: number) => void (t += ms) };
  };

  it('returns as soon as the server answers', async () => {
    let calls = 0;
    const fetchImpl = async () => ({ ok: ++calls >= 3 });
    await expect(waitForServer('http://x', { seconds: 10, fetchImpl, ...clock() })).resolves.toBe(
      true
    );
    expect(calls).toBe(3);
  });

  it('treats a refused connection as not-yet, and gives up at the deadline', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls++;
      throw new Error('ECONNREFUSED');
    };
    await expect(waitForServer('http://x', { seconds: 5, fetchImpl, ...clock() })).resolves.toBe(
      false
    );
    expect(calls).toBe(6);
  });

  it('tries exactly once with no wait', async () => {
    let calls = 0;
    const fetchImpl = async () => ({ ok: (calls++, false) });
    await expect(waitForServer('http://x', { seconds: 0, fetchImpl, ...clock() })).resolves.toBe(
      false
    );
    expect(calls).toBe(1);
  });
});
