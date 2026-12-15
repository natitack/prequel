import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MIN_SCREENSHOT_BYTES,
  commonProblems,
  createShotReport,
  expectedScreenshots,
  findCommonProblems,
  findDuplicateOrBlankScreenshots,
  findMissingScreenshots,
  screenshotName,
} from '../src/index.mjs';

const viewports = { mobile: { width: 375, height: 812 }, desktop: { width: 1280, height: 900 } };
const picture = (fill) => Buffer.alloc(MIN_SCREENSHOT_BYTES, fill);
/** A `readFile` over an in-memory set of PNGs. */
const disk = (files) => (file) => files[file];

describe('expectedScreenshots', () => {
  it('names one file per surface, viewport and theme, as the runner writes them', () => {
    expect(screenshotName('log', 'mobile')).toBe('log-mobile.png');
    expect(screenshotName('log', 'mobile', 'dark')).toBe('log-mobile-dark.png');
    expect(
      expectedScreenshots({
        surfaces: [{ name: 'log' }, { name: 'you' }],
        viewports,
        themes: [{ name: '' }, { name: 'dark' }],
      })
    ).toEqual([
      'log-mobile.png',
      'log-mobile-dark.png',
      'log-desktop.png',
      'log-desktop-dark.png',
      'you-mobile.png',
      'you-mobile-dark.png',
      'you-desktop.png',
      'you-desktop-dark.png',
    ]);
  });

  it('narrows by `only` and defaults to one unnamed theme', () => {
    expect(
      expectedScreenshots({ surfaces: [{ name: 'log' }, { name: 'you' }], viewports, only: 'yo' })
    ).toEqual(['you-mobile.png', 'you-desktop.png']);
  });
});

describe('findMissingScreenshots', () => {
  it('reports each expected name nothing was written for, once', () => {
    const problems = findMissingScreenshots(
      ['log-mobile.png', 'you-mobile.png', 'you-mobile.png'],
      ['/out/log-mobile.png', '/out/extra-mobile.png']
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^missing you-mobile\.png/);
  });

  it('is silent when every expected file was written', () => {
    expect(findMissingScreenshots(['a-mobile.png'], ['/out/a-mobile.png'])).toEqual([]);
  });
});

describe('findDuplicateOrBlankScreenshots', () => {
  const files = {
    '/out/a.png': picture(1),
    '/out/b.png': picture(2),
    '/out/copy-of-a.png': picture(1),
    '/out/blank.png': Buffer.alloc(120, 3),
  };
  const readFile = disk(files);

  it('reports a byte-identical pair against the first of them, and a tiny file', () => {
    expect(findDuplicateOrBlankScreenshots(Object.keys(files), { readFile })).toEqual([
      'copy-of-a.png is byte-identical to a.png',
      'blank.png is 120B — blank?',
    ]);
  });

  it('accepts distinct pictures of a real size', () => {
    expect(findDuplicateOrBlankScreenshots(['/out/a.png', '/out/b.png'], { readFile })).toEqual([]);
  });

  it('lets each check be turned off', () => {
    const all = Object.keys(files);
    expect(findDuplicateOrBlankScreenshots(all, { readFile, distinct: false })).toEqual([
      'blank.png is 120B — blank?',
    ]);
    expect(findDuplicateOrBlankScreenshots(all, { readFile, minBytes: 0 })).toEqual([
      'copy-of-a.png is byte-identical to a.png',
    ]);
  });
});

describe('createShotReport', () => {
  const io = () => ({ exit: vi.fn(), log: vi.fn(), error: vi.fn() });

  it('passes a complete, distinct run and exits nothing', () => {
    const report = createShotReport({
      readFile: disk({ '/out/a-mobile.png': picture(1), '/out/b-mobile.png': picture(2) }),
    });
    report.expect(['a-mobile.png', 'b-mobile.png']);
    report.wrote('/out/a-mobile.png');
    report.wrote('/out/b-mobile.png');
    report.unmatched([]);

    const out = io();
    expect(report.finish(out)).toEqual([]);
    expect(out.exit).not.toHaveBeenCalled();
    expect(out.log).toHaveBeenCalledWith('[shots] 2 screenshots, all present and distinct.');
    expect(report.written()).toEqual(['/out/a-mobile.png', '/out/b-mobile.png']);
  });

  it('claims no distinctness it did not check', () => {
    const report = createShotReport({
      distinct: false,
      readFile: disk({ '/out/a.png': picture(1) }),
    });
    report.expect(['a.png']);
    report.wrote('/out/a.png');
    const out = io();
    report.finish(out);
    expect(out.log).toHaveBeenCalledWith('[shots] 1 screenshots, all present.');
  });

  it('names each file by `nameOf`, so files in sets are told apart by their set', () => {
    const report = createShotReport({
      nameOf: (file) => path.relative('/out', file),
      readFile: disk({
        '/out/broker/a.png': picture(1),
        '/out/gallery/a.png': picture(1),
        '/out/gallery/b.png': Buffer.alloc(10),
      }),
    });
    report.expect(['broker/a.png', 'gallery/a.png', 'gallery/b.png', 'gallery/c.png']);
    report.wrote('/out/broker/a.png');
    report.wrote('/out/gallery/a.png');
    report.wrote('/out/gallery/b.png');

    expect(report.problems()).toEqual([
      expect.stringMatching(/^missing gallery\/c\.png/),
      'gallery/a.png is byte-identical to broker/a.png',
      'gallery/b.png is 10B — blank?',
    ]);
  });

  it('gathers every kind of problem across runs and exits 1', () => {
    const report = createShotReport({
      label: 'chat API',
      readFile: disk({ '/out/a-mobile.png': picture(1), '/out/b-mobile.png': picture(1) }),
    });
    // Appended to after it is handed over, as a mock installer does mid-run.
    const unmatched = [];
    report.unmatched(unmatched);
    report.expect(['a-mobile.png']);
    report.wrote('/out/a-mobile.png');
    report.expect(['b-mobile.png', 'c-mobile.png']);
    report.wrote('/out/b-mobile.png');
    unmatched.push('/api/chat/new', '/api/chat/new');
    report.problem('the fixture clock is wrong');

    const out = io();
    const found = report.finish(out);
    expect(found).toEqual([
      'the fixture clock is wrong',
      expect.stringMatching(/^missing c-mobile\.png/),
      'b-mobile.png is byte-identical to a-mobile.png',
      'unmocked chat API paths: /api/chat/new',
    ]);
    expect(out.exit).toHaveBeenCalledWith(1);
    expect(out.error).toHaveBeenCalledTimes(1 + found.length);
    expect(out.log).not.toHaveBeenCalled();
  });
});

describe('findCommonProblems', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A drawn element of a size, at a place. */
  const element = ({ left = 0, width = 100, height = 100, label = '', ...rest } = {}) => ({
    getBoundingClientRect: () => ({ left, right: left + width, width, height }),
    getAttribute: (name) => (name === 'aria-label' ? label || null : (rest[name] ?? null)),
    textContent: rest.text ?? '',
    closest: (selector) => (rest.inside && selector.includes(rest.inside) ? {} : null),
    classList: { contains: (name) => name === rest.className },
    visibility: rest.visibility ?? 'visible',
  });

  /** The page the probe reads: what each selector finds, and its geometry. */
  function page({ spinner, skeleton, scrollWidth = 375, overlays = [], controls = [] } = {}) {
    vi.stubGlobal('innerWidth', 375);
    vi.stubGlobal('getComputedStyle', (el) => ({ visibility: el.visibility }));
    vi.stubGlobal('document', {
      documentElement: { scrollWidth, clientWidth: 375 },
      querySelector: (selector) => {
        if (selector.includes('aria-label="Loading"')) return spinner ? {} : null;
        return skeleton ? {} : null;
      },
      querySelectorAll: (selector) => (selector.includes('dialog') ? overlays : controls),
    });
  }

  it('reports a spinner by default and nothing else', () => {
    page({ spinner: true, skeleton: true, scrollWidth: 500 });
    expect(findCommonProblems()).toEqual(['still loading']);
    expect(findCommonProblems({ loading: false })).toEqual([]);
  });

  it('reports a skeleton and a sideways scroll when asked', () => {
    page({ skeleton: true, scrollWidth: 412 });
    expect(findCommonProblems({ busy: true, overflow: true })).toEqual([
      'a skeleton is still showing',
      'the page scrolls sideways: 412px in 375px',
    ]);
  });

  it('reports a drawn overlay that leaves the screen, and not a hidden one', () => {
    page({
      overlays: [
        element({ left: 300, width: 200, role: 'menu', label: 'Account' }),
        element({ left: 300, width: 200, role: 'dialog', visibility: 'hidden' }),
        element({ left: 10, width: 300, role: 'dialog' }),
        element({ left: 300, width: 0, role: 'listbox' }),
      ],
    });
    expect(findCommonProblems({ overlays: true })).toEqual([
      'menu "Account" leaves the screen sideways',
    ]);
  });

  it('reports a small control below the breakpoint, but not an exempt or undrawn one', () => {
    const controls = [
      element({ width: 32, height: 32, text: '  Close\n  chat ' }),
      element({ width: 44, height: 44, text: 'Send' }),
      element({ width: 20, height: 20, text: 'inline link', inside: '[role="log"] a' }),
      element({ width: 20, height: 20, text: 'hidden', inside: '[inert]' }),
      element({ width: 1, height: 1, text: 'Skip to content', className: 'sr-only' }),
      element({ width: 0, height: 0, text: 'collapsed' }),
    ];
    page({ controls });
    expect(findCommonProblems({ touchTargets: { below: 768, exempt: '[role="log"] a' } })).toEqual([
      '"Close chat" is a 32×32px target',
    ]);
    // 375 is not below 320: a wide enough screen has no touch floor.
    expect(findCommonProblems({ touchTargets: { below: 320 } })).toEqual([]);
  });

  it('runs inside the page through commonProblems', async () => {
    const evaluate = vi.fn().mockResolvedValue(['still loading']);
    await expect(commonProblems({ evaluate }, { overflow: true })).resolves.toEqual([
      'still loading',
    ]);
    expect(evaluate).toHaveBeenCalledWith(findCommonProblems, { overflow: true });
  });
});
