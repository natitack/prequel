/**
/**
 * The audit's Node-side half: flags, findings and the report, with no browser needed. `audit.mjs`
 * loads this through Node's type stripping, so it uses erasable syntax only.
 */

import { checkRecordHeightCeiling, formatCeilingViolations } from './height-check.ts';

export const DEFAULT_BASE = 'http://localhost:5198';

/** One render of every subject: a viewport width, and whether the page has a touch pointer. */
export interface AuditPass {
  width: number;
  touch?: boolean;
}

/**
 * 390 is the narrowest iPhone, 768 is Tailwind's `md`, 1280 matches `VIEWPORTS.desktop`, and 1024
 * with touch is a tablet past `md`, where react-ui keeps 44px targets under `pointer-coarse`.
 */
export const PASSES: AuditPass[] = [
  { width: 390 },
  { width: 768 },
  { width: 1280 },
  { width: 1024, touch: true },
];

/** How a finding's line and the summary name a pass: `768px`, or `1024px touch`. */
export function passLabel({ width, touch }: AuditPass): string {
  return touch === true ? `${width}px touch` : `${width}px`;
}

/** A finger is assumed below `md`, and anywhere a touch pass renders. */
export function checksTap({ width, touch }: AuditPass, md: number): boolean {
  return touch === true || width < md;
}

export type AuditCheck = 'overflow' | 'tap' | 'landmark' | 'ceiling' | 'console' | 'render';

/** `message` is the line a human reads; a JSON consumer filters on `check`. */
export interface AuditFinding {
  check: AuditCheck;
  message: string;
  detail?: string[];
}

export interface AuditArgs {
  base: string;
  only: string;
  mode: string;
  passes: AuditPass[];
  /** Where to write the JSON report, or null for none. */
  json: string | null;
  /** A file to append a markdown summary to (CI passes `$GITHUB_STEP_SUMMARY`). */
  summary: string | null;
  wait: number;
  /** Findings exit 0 instead of 1. A run that audited nothing still exits 2. */
  reportOnly: boolean;
}

const VALUED = ['base', 'only', 'mode', 'width', 'json', 'summary', 'wait'];

/** `--name value` flags and `--report-only`. A file flag with no value throws, not falls back. */
export function parseAuditArgs(argv: string[]): AuditArgs {
  const value = (name: string): string | undefined => {
    const at = argv.indexOf(`--${name}`);
    if (at === -1) return undefined;
    const next = argv[at + 1];
    return next && !next.startsWith('--') ? next : '';
  };
  const unknown = argv.filter(
    (arg) =>
      arg.startsWith('--') &&
      arg !== '--' &&
      arg !== '--report-only' &&
      !VALUED.includes(arg.slice(2))
  );
  if (unknown.length) throw new Error(`unknown flag ${unknown.join(', ')}`);

  const file = (name: string): string | null => {
    const got = value(name);
    if (got === undefined) return null;
    if (!got) throw new Error(`--${name} needs a file path`);
    return got;
  };
  const number = (name: string, fallback: number): number => {
    const got = value(name);
    if (!got) return fallback;
    const n = Number(got);
    if (!Number.isFinite(n) || n < 0) throw new Error(`--${name} needs a number, got "${got}"`);
    return n;
  };

  return {
    base: value('base') || DEFAULT_BASE,
    only: value('only') || '',
    mode: value('mode') || 'light',
    passes: value('width') === undefined ? PASSES : [{ width: number('width', 390) }],
    json: file('json'),
    summary: file('summary'),
    wait: number('wait', 0),
    reportOnly: argv.includes('--report-only'),
  };
}

interface Described {
  tag: string;
  cls: string;
  loc: string;
  text: string;
}

/** What `collect()` returns from the page — data, never verdicts. */
export interface CollectResult {
  fatal?: string;
  overflowBy?: number;
  culprits?: (Described & { right: number })[];
  small?: (Described & { height: number })[];
  mains?: Described[];
  recordHeights?: { height: number }[];
  skip?: Record<string, string>;
}

/** Turns one surface's measurements into findings, in the order the audit prints them. */
export function findingsFromResult(
  result: CollectResult,
  { width, minTap, maxRecordHeight }: { width: number; minTap: number; maxRecordHeight: number }
): AuditFinding[] {
  if (result.fatal) return [{ check: 'render', message: result.fatal }];
  const found: AuditFinding[] = [];

  if ((result.overflowBy ?? 0) > 1) {
    const who = (result.culprits ?? [])
      .slice(0, 3)
      .map((c) => `${c.tag}.${c.cls || '(no class)'} → ${c.right}px  ${c.loc}`);
    found.push({
      check: 'overflow',
      message: `horizontal scroll: document is ${result.overflowBy}px wider than the viewport`,
      detail: who.length ? who : ['(every candidate sits under a clipping ancestor)'],
    });
  }
  for (const el of result.small ?? []) {
    found.push({
      check: 'tap',
      message: `tap target ${el.height}px < ${minTap}px: ${el.tag}${el.text ? ` "${el.text}"` : ''}`,
      detail: [el.cls, el.loc],
    });
  }
  for (const el of result.mains ?? []) {
    found.push({
      check: 'landmark',
      message: 'subject renders its own <main> — the shell already supplies the landmark',
      detail: [el.loc],
    });
  }
  if (width === 390 && result.recordHeights) {
    const over = checkRecordHeightCeiling(result.recordHeights, width, maxRecordHeight);
    for (const message of formatCeilingViolations(over, maxRecordHeight, width)) {
      found.push({ check: 'ceiling', message });
    }
  }
  return found;
}

/** The exact text `audit.mjs` prints after `[<pass label>] `. */
export function formatFinding(finding: AuditFinding): string {
  return [finding.message, ...(finding.detail ?? [])].join('\n      ');
}

export interface SubjectFailure {
  name: string;
  passes: { pass: AuditPass; found: AuditFinding[] }[];
}

export interface AuditReport {
  version: 2;
  base: string;
  mode: string;
  passes: AuditPass[];
  counts: {
    subjects: number;
    surfaces: number;
    audited: number;
    didNotRender: number;
    withFindings: number;
  };
  /** Every suppression a subject's `meta.audit` asked for, with its reason. */
  suppressions: { subject: string; check: string; reason: string }[];
  failures: { subject: string; passes: (AuditPass & { findings: AuditFinding[] })[] }[];
}

export function buildAuditReport(run: {
  base: string;
  mode: string;
  passes: AuditPass[];
  subjects: string[];
  audited: number;
  broken: number;
  failures: SubjectFailure[];
  suppressions: { subject: string; check: string; reason: string }[];
}): AuditReport {
  return {
    version: 2,
    base: run.base,
    mode: run.mode,
    passes: run.passes,
    counts: {
      subjects: run.subjects.length,
      surfaces: run.subjects.length * run.passes.length,
      audited: run.audited,
      didNotRender: run.broken,
      withFindings: run.failures.length,
    },
    suppressions: run.suppressions,
    failures: run.failures.map((f) => ({
      subject: f.name,
      passes: f.passes.map(({ pass, found }) => ({ ...pass, findings: found })),
    })),
  };
}

export function formatSummaryLine(report: AuditReport): string {
  const { audited, surfaces, withFindings, didNotRender } = report.counts;
  const passes = report.passes.map(passLabel).join(', ');
  return (
    `[audit] ${audited}/${surfaces} surfaces at ${passes}, mode=${report.mode} — ` +
    `${withFindings} subject(s) with findings, ${didNotRender} that did not render`
  );
}

/**
 * 0 clean, 1 findings, 2 nothing could be audited, which stays 2 under `--report-only`.
 * 207 identical render failures would describe the harness, not the components.
 */
export function auditExitCode(
  report: AuditReport,
  { reportOnly }: { reportOnly: boolean }
): number {
  const { subjects, audited, didNotRender, withFindings } = report.counts;
  if (subjects === 0) return 2;
  if (audited > 0 && didNotRender === audited) return 2;
  if (withFindings === 0 || reportOnly) return 0;
  return 1;
}

/** Longest finding table the step summary carries; the JSON has all of it. */
const SUMMARY_ROWS = 50;

const cell = (text: string) => text.replace(/[\\|]/g, '\\$&').replace(/\s+/g, ' ').trim();

/** A markdown summary for a CI step summary. The JSON report is the full record. */
export function summarizeAuditReport(report: AuditReport): string {
  const rows = report.failures.flatMap((f) =>
    f.passes.flatMap((p) =>
      p.findings.map(
        (x) => `| ${cell(f.subject)} | ${passLabel(p)} | ${x.check} | ${cell(formatFinding(x))} |`
      )
    )
  );
  const out = [
    '### Design lab audit',
    '',
    formatSummaryLine(report).replace(/^\[audit\] /, ''),
    '',
  ];
  if (rows.length) {
    out.push('| Subject | Pass | Check | Finding |', '| --- | --- | --- | --- |');
    out.push(...rows.slice(0, SUMMARY_ROWS));
    if (rows.length > SUMMARY_ROWS) {
      out.push('', `…and ${rows.length - SUMMARY_ROWS} more; the JSON report has every one.`);
    }
    out.push('');
  }
  if (report.suppressions.length) {
    out.push(
      `<details><summary>${report.suppressions.length} honoured suppression(s)</summary>`,
      ''
    );
    for (const s of report.suppressions) out.push(`- ${s.subject}: ${s.check} — ${cell(s.reason)}`);
    out.push('', '</details>', '');
  }
  return out.join('\n');
}

/**
 * Polls `url` until it answers 2xx, for up to `seconds` (0 = one attempt).
 * Without it a missing dev server fails each surface in turn; with it, the audit exits 2 once.
 */
export async function waitForServer(
  url: string,
  {
    seconds,
    fetchImpl = fetch,
    sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
    now = Date.now,
  }: {
    seconds: number;
    fetchImpl?: (url: string) => Promise<{ ok: boolean }>;
    sleep?: (ms: number) => Promise<void>;
    now?: () => number;
  }
): Promise<boolean> {
  const deadline = now() + seconds * 1000;
  for (;;) {
    try {
      if ((await fetchImpl(url)).ok) return true;
    } catch {
      /* not listening yet */
    }
    if (now() >= deadline) return false;
    await sleep(1000);
  }
}
