#!/usr/bin/env node
/**
 * Renders every component and screen at three widths and on a touch tablet, checking geometry, tap
 * targets and landmarks in a real browser. It needs a running dev server, so it is a report, not a
 * push gate.
 */

import { appendFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBrowser, recycling } from '@workers/spa-e2e';

import {
  auditExitCode,
  buildAuditReport,
  checksTap,
  findingsFromResult,
  formatFinding,
  formatSummaryLine,
  parseAuditArgs,
  passLabel,
  summarizeAuditReport,
  waitForServer,
} from './src/audit-report.ts';
import { MAX_RECORD_HEIGHT } from './src/height-check.ts';
import { labSubjects, settleStage } from './src/lab-subjects.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** Tailwind's `md` breakpoint, in px: a mouse pass checks taps only below it. */
const MD = 768;

/** The tap-target floor, in px: WCAG 2.5.8's minimum, and Apple's guideline figure. */
const MIN_TAP = 44;

let args;
try {
  args = parseAuditArgs(process.argv.slice(2));
} catch (error) {
  console.error(`[audit] ${error.message}`);
  process.exit(2);
}
const { base, only, mode, passes } = args;

const subjects = labSubjects(HERE).filter((name) => !only || name.includes(only));

/**
 * Drives `preview.html`, not `index.html`: the shell's nav and cards would narrow the stage.
 * The bare stage has no `<main>`, so the landmark rule is that the subject contributes zero.
 */
const url = (name, width) =>
  `${base}/preview.html?c=${encodeURIComponent(name)}&mode=${mode}&w=${width}`;

/** Console messages this run ignores: harness and environment noise only, never a component's. */
const BENIGN_CONSOLE = [
  // Vite's HMR chatter, the dev server's missing favicon, and websocket teardown.
  /\[vite\]/i,
  /favicon\.ico/i,
  /WebSocket connection to .* failed/i,
];

/** Every assertion for a surface, in one `page.evaluate`: it returns data, not verdicts. */
const collect = ({ minTap, checkTap }) => {
  const stage = document.querySelector('[data-lab-ready]');
  if (!stage) return { fatal: 'no [data-lab-ready] in the document' };

  // Declared by the preview as `meta.audit`, carried out through Stage.tsx.
  let skip = {};
  try {
    skip = JSON.parse(stage.getAttribute('data-lab-audit-skip') || '{}');
  } catch {
    /* a malformed attribute suppresses nothing, which is the safe direction */
  }

  const viewport = document.documentElement.clientWidth;
  const loc = (el) => el.getAttribute('data-loc') || '';
  const describe = (el) => {
    // Collapse whitespace: a multi-line class would break the `data-loc` line of every finding.
    const cls = typeof el.className === 'string' ? el.className : '';
    return {
      tag: el.tagName.toLowerCase(),
      cls: cls.replace(/\s+/g, ' ').trim().slice(0, 80),
      loc: loc(el),
      text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40),
    };
  };

  // The culprit must be able to scroll: an ancestor that clips hides it, so only scrollers count.
  // Otherwise every `overflow-hidden` child is reported as page overflow.
  const root = document.documentElement;
  const overflowBy = skip.overflow ? 0 : root.scrollWidth - root.clientWidth;
  const culprits = [];
  if (overflowBy > 1) {
    for (const el of document.querySelectorAll('*')) {
      const right = el.getBoundingClientRect().right;
      if (right <= viewport + 1) continue;
      let clipped = false;
      for (let a = el.parentElement; a; a = a.parentElement) {
        if (getComputedStyle(a).overflowX !== 'visible') {
          clipped = true;
          break;
        }
      }
      if (!clipped) culprits.push({ ...describe(el), right: Math.round(right) });
    }
  }

  // Not tap targets: `tabindex="-1"` specimens, tab panels (scroll regions) and inline links.
  // A roving-tabindex item carries `tabindex="0"`, so the active one is still measured.
  const INTERACTIVE =
    'button, a[href], input, select, textarea, [role="button"], [tabindex]:not([tabindex="-1"])';
  const small = [];
  if (checkTap && !skip.tap) {
    for (const el of stage.querySelectorAll(INTERACTIVE)) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (el.closest('[hidden], [aria-hidden="true"]')) continue;
      if (el.getAttribute('role') === 'tabpanel') continue;
      if (getComputedStyle(el).display === 'inline') continue;
      if (rect.height >= minTap - 0.5) continue;
      small.push({ ...describe(el), height: Math.round(rect.height * 10) / 10 });
    }
  }

  const mains = skip.landmark ? [] : [...stage.querySelectorAll('main')].map(describe);
  if (!skip.landmark && stage.tagName === 'MAIN') mains.push(describe(stage));

  // Per-record heights for the Node-side ceiling check. The browser cannot import its module.
  const recordHeights = skip.ceiling
    ? []
    : [...stage.querySelectorAll('[aria-expanded]')].map((el) => ({
        height: Math.round(el.getBoundingClientRect().height),
      }));

  return { overflowBy, culprits, small, mains, recordHeights, skip };
};

const preview = `${base}/preview.html`;
if (!(await waitForServer(preview, { seconds: args.wait }))) {
  console.error(
    `[audit] no lab dev server answered at ${preview}` +
      (args.wait ? ` within ${args.wait}s` : '') +
      ' — start one with `pnpm --filter @lab/ui dev`.'
  );
  process.exit(2);
}

const browser = await openBrowser();

/** Subjects per browser context: a walk of the whole lab outlasts one context's sockets. */
const CONTEXT_EVERY = 12;

const failures = [];
const suppressions = [];
let audited = 0;
let broken = 0;

/** One context per pass, all open at once, so a subject's findings print as it finishes. */
const lanes = new Map(
  passes.map((pass) => [
    pass,
    recycling(async () => {
      const context = await browser.newContext({
        viewport: { width: pass.width, height: 900 },
        // Chromium's touch emulation makes `(pointer: coarse)` match, as on a tablet.
        hasTouch: pass.touch === true,
      });
      return context.newPage();
    }, CONTEXT_EVERY),
  ])
);

for (const name of subjects) {
  const forSubject = [];
  let skipped = {};

  for (const pass of passes) {
    const { width } = pass;
    const page = await lanes.get(pass).page();
    const noise = [];
    const pending = [];
    const onConsole = (msg) => {
      const type = msg.type();
      if (type !== 'error' && type !== 'warning') return;
      // `msg.text()` is React's format string, so the arguments are resolved and interpolated.
      pending.push(
        (async () => {
          let text = msg.text();
          if (text.includes('%s') || text.includes('%o') || text.includes('%c')) {
            const args = await Promise.all(
              msg.args().map((a) =>
                a
                  .jsonValue()
                  .then((v) => (typeof v === 'string' ? v : JSON.stringify(v)))
                  .catch(() => null)
              )
            );
            const rest = args.slice(1).filter((v) => v !== null && v !== undefined);
            let at = 0;
            text = text.replace(/%[sodifOc]/g, () => String(rest[at++] ?? '?'));
            const unused = rest.slice(at).join(' ');
            if (unused) text += ` ${unused}`;
          }
          if (BENIGN_CONSOLE.some((re) => re.test(text))) return;
          noise.push(`${type}: ${text.slice(0, 300)}`);
        })()
      );
    };
    const onPageError = (error) => noise.push(`pageerror: ${error.message.split('\n')[0]}`);
    page.on('console', onConsole);
    page.on('pageerror', onPageError);

    const found = [];
    try {
      await page.goto(url(name, width), { waitUntil: 'domcontentloaded' });
      await settleStage(page, name);

      const result = await page.evaluate(collect, {
        minTap: MIN_TAP,
        checkTap: checksTap(pass, MD),
      });

      if (!result.fatal) skipped = result.skip ?? {};
      found.push(
        ...findingsFromResult(result, {
          width,
          minTap: MIN_TAP,
          maxRecordHeight: MAX_RECORD_HEIGHT,
        })
      );
    } catch (error) {
      broken++;
      found.push({
        check: 'render',
        message: `did not render: ${error.message.split('\n')[0]}`,
      });
    }

    await Promise.all(pending);
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
    if (!skipped.console) {
      for (const line of [...new Set(noise)]) {
        found.push({ check: 'console', message: `console — ${line}` });
      }
    }

    audited++;
    if (found.length) forSubject.push({ pass, found });
  }

  // Every honoured suppression is printed on every run, so a stale one stays visible.
  for (const [check, why] of Object.entries(skipped)) {
    console.log(`↷ ${name}: ${check} check skipped — ${why}`);
    suppressions.push({ subject: name, check, reason: why });
  }

  if (forSubject.length) {
    failures.push({ name, passes: forSubject });
    console.log(`\n✗ ${name}`);
    for (const { pass, found } of forSubject) {
      for (const finding of found) console.log(`  [${passLabel(pass)}] ${formatFinding(finding)}`);
    }
  }
}

for (const lane of lanes.values()) await lane.close();
await browser.close();

const report = buildAuditReport({
  base,
  mode,
  passes,
  subjects,
  audited,
  broken,
  failures,
  suppressions,
});
console.log(`\n${formatSummaryLine(report)}`);
if (args.json) {
  writeFileSync(args.json, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`[audit] JSON report → ${args.json}`);
}
if (args.summary) appendFileSync(args.summary, `${summarizeAuditReport(report)}\n`);

if (!subjects.length) {
  console.error(`[audit] --only "${only}" matched no subject.`);
} else if (report.counts.didNotRender === report.counts.audited) {
  console.error(
    '[audit] no surface rendered — the report describes the harness, not the subjects.'
  );
}
process.exit(auditExitCode(report, { reportOnly: args.reportOnly }));
