/**
 * The runner's loop against a fake browser: what it writes, what it skips and
 * what it tells a report. Real Chromium is each app's `e2e/screenshot.mjs`.
 */
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const browser = vi.hoisted(() => ({ pages: [], contexts: [], closed: 0 }));

vi.mock('@playwright/test', () => {
  const newPage = (context) => {
    const page = {
      visited: [],
      shots: [],
      context: () => context,
      on: vi.fn(),
      goto: vi.fn((url) => Promise.resolve(void page.visited.push(url))),
      evaluate: vi.fn().mockResolvedValue(undefined),
      waitForTimeout: vi.fn().mockResolvedValue(undefined),
      screenshot: vi.fn((options) => Promise.resolve(void page.shots.push(options))),
    };
    browser.pages.push(page);
    return page;
  };
  const launched = {
    newContext: vi.fn((options) => {
      const context = {
        options,
        addInitScript: vi.fn().mockResolvedValue(undefined),
        newPage: vi.fn(() => Promise.resolve(newPage(context))),
        close: vi.fn().mockResolvedValue(undefined),
      };
      browser.contexts.push(context);
      return Promise.resolve(context);
    }),
    close: vi.fn(() => Promise.resolve(void (browser.closed += 1))),
  };
  return {
    chromium: {
      launch: vi.fn(() => Promise.resolve(launched)),
      connectOverCDP: vi.fn(() => Promise.resolve(launched)),
    },
    // The index also builds the `test` fixture, which this suite never runs.
    test: { extend: vi.fn(() => ({})) },
  };
});

vi.mock('node:fs', () => ({ default: { mkdirSync: vi.fn(), readFileSync: vi.fn() } }));

const { chromium } = await import('@playwright/test');
const {
  runScreenshots,
  createShotReport,
  VIEWPORTS,
  parseScreenshotArgs,
  defaultOut,
  openBrowser,
  recycling,
} = await import('../src/index.mjs');

const base = 'http://localhost:5199';
const out = '/out';
const surfaces = [
  { name: 'home', path: '/' },
  { name: 'you', path: '/you', fullPage: true },
];
const names = (files) => files.map((file) => path.basename(file));

beforeEach(() => {
  browser.pages.length = 0;
  browser.contexts.length = 0;
  browser.closed = 0;
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

describe('runScreenshots', () => {
  it('writes one PNG per viewport, theme and surface, and closes the browser', async () => {
    const installMocks = vi.fn();
    const initScript = () => {};
    const written = await runScreenshots({
      base,
      out,
      surfaces,
      installMocks,
      themes: [{ name: '' }, { name: 'dark', initScript }],
    });

    expect(names(written)).toEqual([
      'home-mobile.png',
      'you-mobile.png',
      'home-mobile-dark.png',
      'you-mobile-dark.png',
      'home-desktop.png',
      'you-desktop.png',
      'home-desktop-dark.png',
      'you-desktop-dark.png',
    ]);
    expect(browser.contexts).toHaveLength(4);
    expect(browser.contexts[0].options).toMatchObject({ viewport: VIEWPORTS.mobile });
    expect(browser.contexts[1].addInitScript).toHaveBeenCalledWith(initScript);
    expect(installMocks).toHaveBeenCalledTimes(4);
    expect(browser.pages[0].visited).toEqual([`${base}/`, `${base}/you`]);
    expect(browser.pages[0].shots.map((shot) => shot.fullPage)).toEqual([false, true]);
    // The default settle is a pause, after the fonts have loaded.
    expect(browser.pages[0].evaluate).toHaveBeenCalledTimes(2);
    expect(browser.pages[0].waitForTimeout).toHaveBeenCalledWith(500);
    expect(browser.closed).toBe(1);
  });

  it('narrows by `only` and can skip the font wait', async () => {
    const written = await runScreenshots({
      base,
      out,
      only: 'yo',
      surfaces,
      viewports: { w320: { width: 320, height: 640 } },
      installMocks: vi.fn(),
      waitForFonts: false,
    });
    expect(names(written)).toEqual(['you-w320.png']);
    expect(browser.pages[0].evaluate).not.toHaveBeenCalled();
  });

  it('hands settle the viewport and a capture for further shots mid-flow', async () => {
    const seen = [];
    const written = await runScreenshots({
      base,
      out,
      surfaces: [{ name: 'sheet', path: '/you' }],
      viewports: { mobile: VIEWPORTS.mobile },
      themes: [{ name: 'dark' }],
      installMocks: vi.fn(),
      settle: async (_page, surface, shot) => {
        seen.push([surface.name, shot.viewport, shot.size.width, shot.theme.name]);
        await shot.capture('open');
        await shot.capture('long', { fullPage: true });
      },
    });
    expect(seen).toEqual([['sheet', 'mobile', 375, 'dark']]);
    expect(names(written)).toEqual([
      'sheet-open-mobile-dark.png',
      'sheet-long-mobile-dark.png',
      'sheet-mobile-dark.png',
    ]);
    expect(browser.pages[0].shots.map((shot) => shot.fullPage)).toEqual([false, true, false]);
  });

  it('skips a surface whose probe finds a problem or whose settle throws, and carries on', async () => {
    const probe = vi.fn((_page, surface, shot) =>
      Promise.resolve(
        surface.name === 'home' && shot.viewport === 'mobile' ? ['still loading'] : []
      )
    );
    const settle = vi.fn((_page, surface, shot) => {
      if (surface.name === 'you' && shot.viewport === 'desktop') throw new Error('no such button');
    });
    const report = createShotReport({
      readFile: () => Buffer.alloc(0),
      minBytes: 0,
      distinct: false,
    });
    const written = await runScreenshots({
      base,
      out,
      surfaces,
      installMocks: vi.fn(),
      settle,
      probe,
      report,
    });

    expect(names(written)).toEqual(['you-mobile.png', 'home-desktop.png']);
    expect(console.log).toHaveBeenCalledWith('[shots]', '✗ home-mobile:', '@375: still loading');
    expect(report.written()).toEqual(written);
    expect(report.problems()).toEqual([
      expect.stringMatching(/^missing home-mobile\.png/),
      expect.stringMatching(/^missing you-desktop\.png/),
    ]);
    expect(browser.closed).toBe(1);
  });
});

describe('runScreenshots with contextEvery', () => {
  it('opens a fresh context every `contextEvery` surfaces, set up as the first one was', async () => {
    const installMocks = vi.fn();
    const initScript = () => {};
    const many = ['a', 'b', 'c', 'd', 'e'].map((name) => ({ name, path: `/${name}` }));
    const written = await runScreenshots({
      base,
      out,
      surfaces: many,
      viewports: { mobile: VIEWPORTS.mobile },
      themes: [{ name: 'dark', initScript }],
      installMocks,
      contextEvery: 2,
    });

    expect(names(written)).toEqual(many.map(({ name }) => `${name}-mobile-dark.png`));
    expect(browser.contexts).toHaveLength(3);
    for (const context of browser.contexts) {
      expect(context.options).toMatchObject({ viewport: VIEWPORTS.mobile });
      expect(context.addInitScript).toHaveBeenCalledWith(initScript);
      expect(context.close).toHaveBeenCalledTimes(1);
    }
    expect(browser.pages.map((page) => page.visited.length)).toEqual([2, 2, 1]);
    expect(installMocks.mock.calls.map(([page]) => page)).toEqual(browser.pages);
    for (const page of browser.pages) {
      expect(page.on).toHaveBeenCalledWith('pageerror', expect.any(Function));
    }
  });

  it('opens no context for a viewport `only` leaves nothing to capture', async () => {
    const written = await runScreenshots({
      base,
      out,
      only: 'nothing',
      surfaces,
      installMocks: vi.fn(),
    });
    expect(written).toEqual([]);
    expect(browser.contexts).toHaveLength(0);
    expect(browser.closed).toBe(1);
  });
});

describe('openBrowser', () => {
  it('connects to the Chromium at PLAYWRIGHT_CDP_ENDPOINT, and launches one without it', async () => {
    chromium.launch.mockClear();
    chromium.connectOverCDP.mockClear();
    await openBrowser({ PLAYWRIGHT_CDP_ENDPOINT: 'http://localhost:9222' });
    expect(chromium.connectOverCDP).toHaveBeenCalledWith('http://localhost:9222');
    expect(chromium.launch).not.toHaveBeenCalled();

    await openBrowser({});
    expect(chromium.launch).toHaveBeenCalledTimes(1);
    expect(chromium.connectOverCDP).toHaveBeenCalledTimes(1);
  });
});

describe('recycling', () => {
  /** An `open` whose pages count how often their context was closed. */
  const opener = () => {
    const opened = [];
    const open = vi.fn(() => {
      const context = {
        closed: 0,
        close: vi.fn(() => Promise.resolve(void (context.closed += 1))),
      };
      const page = { context: () => context };
      opened.push(page);
      return Promise.resolve(page);
    });
    return { open, opened };
  };

  it('hands out one page `every` times, then closes its context and opens the next', async () => {
    const { open, opened } = opener();
    const pages = recycling(open, 2);
    const handed = [];
    for (let i = 0; i < 5; i++) handed.push(await pages.page());

    expect(open).toHaveBeenCalledTimes(3);
    expect(handed).toEqual([opened[0], opened[0], opened[1], opened[1], opened[2]]);
    expect(opened.map((page) => page.context().closed)).toEqual([1, 1, 0]);
    await pages.close();
    expect(opened[2].context().closed).toBe(1);
  });

  it('keeps one page for good by default, and opens nothing until asked', async () => {
    const { open, opened } = opener();
    const pages = recycling(open);
    await pages.close();
    expect(open).not.toHaveBeenCalled();

    for (let i = 0; i < 50; i++) await pages.page();
    expect(opened).toHaveLength(1);
    await pages.close();
    await pages.close();
    expect(opened[0].context().closed).toBe(1);
  });
});

describe('harness arguments', () => {
  it('reads --base, --out and --only over the defaults', () => {
    expect(parseScreenshotArgs(['--only', 'log'], { base: 'http://x', out: '/o' })).toEqual({
      base: 'http://x',
      out: '/o',
      only: 'log',
    });
    expect(parseScreenshotArgs(['--base', 'http://y'], { out: '/o' }).base).toBe('http://y');
  });

  it('puts the default output beside the harness', () => {
    expect(defaultOut('file:///repo/workers/app/e2e/screenshot.mjs')).toBe(
      '/repo/workers/app/e2e/.screenshots'
    );
  });
});
