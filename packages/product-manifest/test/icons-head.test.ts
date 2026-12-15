/** `injectIconHeadBlock` edits hand-written source, so a silent repair would eat an edit. */
import { describe, it, expect } from 'vitest';
import {
  ICON_BLOCK_BEGIN,
  ICON_BLOCK_END,
  ICON_ASSETS,
  WEBMANIFEST_PATH,
  iconHeadLinks,
  injectIconHeadBlock,
  renderIconHeadBlock,
} from '../src/icons/index.js';

const BLOCK = renderIconHeadBlock({ shortName: 'Notes', themeColor: '#ffffff' });

const PLAIN = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Notes</title>
  </head>
  <body></body>
</html>
`;

const WITH_BOOT = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Notes</title>
    <script src="/theme-boot.js"></script>
  </head>
  <body></body>
</html>
`;

describe('renderIconHeadBlock', () => {
  it('contains no <script> — the CSP has no unsafe-inline', () => {
    // Asserted here, not by gen-spa-headers, whose message names theme-boot.js.
    expect(/<script/i.test(BLOCK)).toBe(false);
  });

  it('links exactly one theme-color, with no media attribute', () => {
    // The UA takes the first theme-color that matches, so a light/dark pair breaks dark mode.
    expect(BLOCK.match(/<meta name="theme-color"/g)).toHaveLength(1);
    expect(/<meta name="theme-color"[^>]*\bmedia=/.test(BLOCK)).toBe(false);
    expect(BLOCK).toContain('content="#ffffff"');
  });

  it('ships both capability metas and a non-translucent status bar', () => {
    // iOS reads only the apple- prefixed one; Chrome warns without the other.
    expect(BLOCK).toContain('<meta name="mobile-web-app-capable" content="yes" />');
    expect(BLOCK).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />');
    // black-translucent needs a top safe-area inset; asserted on the tag, not the block text.
    const statusBar =
      /<meta name="apple-mobile-web-app-status-bar-style" content="([^"]*)" \/>/.exec(BLOCK);
    expect(statusBar?.[1]).toBe('default');
  });

  it('makes the status bar translucent for an edge-to-edge app', () => {
    // The page paints under the clock itself, so its edges follow dark mode.
    const block = renderIconHeadBlock({
      shortName: 'Notes',
      themeColor: '#ffffff',
      edgeToEdge: true,
    });
    const statusBar =
      /<meta name="apple-mobile-web-app-status-bar-style" content="([^"]*)" \/>/.exec(block);
    expect(statusBar?.[1]).toBe('black-translucent');
    expect(/<script/i.test(block)).toBe(false);
  });

  it('titles the home-screen icon separately from <title>', () => {
    // These SPAs mutate document.title per route, so adding from /login mislabels the icon.
    expect(BLOCK).toContain('<meta name="apple-mobile-web-app-title" content="Notes" />');
  });

  it('gives the .ico an explicit size so the SVG wins where supported', () => {
    expect(BLOCK).toContain('<link rel="icon" href="/favicon.ico" sizes="32x32" />');
    expect(BLOCK).toContain('<link rel="icon" href="/favicon.svg" type="image/svg+xml" />');
    expect(BLOCK).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
  });
});

describe('injectIconHeadBlock', () => {
  it('inserts before </head> when the document has no head script', () => {
    const { outcome, html } = injectIconHeadBlock(PLAIN, BLOCK);
    expect(outcome).toBe('inserted');
    expect(html).toContain(BLOCK);
    expect(html.indexOf(ICON_BLOCK_END)).toBeLessThan(html.indexOf('</head>'));
  });

  it('inserts BEFORE theme-boot.js, which must stay last in <head>', () => {
    // theme-boot.js rewrites the theme-color meta at parse time, so the meta must already exist.
    // Appending after it leaves querySelector null and a light bar in dark mode.
    const { html } = injectIconHeadBlock(WITH_BOOT, BLOCK);
    expect(html.indexOf('<meta name="theme-color"')).toBeLessThan(
      html.indexOf('<script src="/theme-boot.js">')
    );
  });

  it('is idempotent', () => {
    const once = injectIconHeadBlock(WITH_BOOT, BLOCK).html;
    const twice = injectIconHeadBlock(once, BLOCK);
    expect(twice.outcome).toBe('unchanged');
    expect(twice.html).toBe(once);
  });

  it('replaces a stale block in place rather than appending a second', () => {
    const stale = injectIconHeadBlock(
      WITH_BOOT,
      renderIconHeadBlock({ shortName: 'Old', themeColor: '#ffffff' })
    ).html;
    const { outcome, html } = injectIconHeadBlock(stale, BLOCK);
    expect(outcome).toBe('replaced');
    expect(
      html.match(new RegExp(ICON_BLOCK_BEGIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))
    ).toHaveLength(1);
    expect(html).toContain('content="Notes"');
    expect(html).not.toContain('content="Old"');
    expect(html).toContain('<title>Notes</title>');
    expect(html).toContain('<script src="/theme-boot.js"></script>');
  });

  it('preserves the head indentation of the file it edits', () => {
    const { html } = injectIconHeadBlock(PLAIN, BLOCK);
    for (const line of html.split('\n')) {
      if (line.includes('rel="manifest"')) expect(line.startsWith('    <link')).toBe(true);
    }
  });

  it.each([
    ['only a BEGIN marker', PLAIN.replace('</head>', `  ${ICON_BLOCK_BEGIN}\n  </head>`)],
    ['only an END marker', PLAIN.replace('</head>', `  ${ICON_BLOCK_END}\n  </head>`)],
    [
      'the markers reversed',
      PLAIN.replace('</head>', `  ${ICON_BLOCK_END}\n  ${ICON_BLOCK_BEGIN}\n  </head>`),
    ],
    [
      'a duplicated block',
      PLAIN.replace(
        '</head>',
        `  ${ICON_BLOCK_BEGIN}\n  ${ICON_BLOCK_END}\n  ${ICON_BLOCK_BEGIN}\n  ${ICON_BLOCK_END}\n  </head>`
      ),
    ],
  ])('refuses to guess when the markers are damaged: %s', (_label, html) => {
    expect(() => injectIconHeadBlock(html, BLOCK)).toThrow();
  });

  it('refuses a document with no </head>', () => {
    expect(() => injectIconHeadBlock('<html><body></body></html>', BLOCK)).toThrow(/<\/head>/);
  });
});

describe('iconHeadLinks', () => {
  it('is the link set the SPA block renders, so a hand-built head and a SPA head agree', () => {
    const links = iconHeadLinks();
    expect(links.map((link) => link.href)).toEqual([
      '/favicon.ico',
      '/favicon.svg',
      '/favicon-96.png',
      '/apple-touch-icon.png',
      WEBMANIFEST_PATH,
    ]);
    for (const { rel, href } of links) {
      expect(BLOCK).toContain(`<link rel="${rel}" href="${href}"`);
    }
    // Every linked icon is a file the generator writes.
    const written = new Set(ICON_ASSETS.map((asset) => asset.path));
    for (const { rel, href } of links) if (rel !== 'manifest') expect(written.has(href)).toBe(true);
  });
});
