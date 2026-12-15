/**
 * The generated `<head>` block, and the idempotent injector that puts it into `index.html`.
 */
import { ICON_ASSETS, WEBMANIFEST_PATH } from './assets.js';

export const ICON_BLOCK_BEGIN =
  '<!-- BEGIN generated app-icon tags — scripts/gen/gen-app-icons.mjs. Do not edit. -->';
export const ICON_BLOCK_END = '<!-- END generated app-icon tags -->';

export interface IconHeadBlockInput {
  shortName: string;
  themeColor: string;
  /** Set when the app draws under the iOS status bar; see `edgeToEdge` on the manifest. */
  edgeToEdge?: boolean;
  indent?: string;
}

export interface IconHeadLink {
  rel: 'icon' | 'apple-touch-icon' | 'manifest';
  href: string;
  type?: string;
  sizes?: string;
}

/** The icon and manifest `<link>`s, in head order: what any head linking the icons must carry. */
export function iconHeadLinks(): IconHeadLink[] {
  const svg = ICON_ASSETS.find((a) => a.kind === 'svg');
  const ico = ICON_ASSETS.find((a) => a.kind === 'ico');
  const apple = ICON_ASSETS.find((a) => a.file === 'apple-touch-icon.png');
  const rasterFavicon = ICON_ASSETS.find((a) => a.file === 'favicon-96.png');
  if (!svg || !ico || !apple || !rasterFavicon) {
    throw new Error('iconHeadLinks: ICON_ASSETS is missing a file the head links');
  }
  return [
    // `sizes` is load-bearing: without it Chrome may pick the .ico over the SVG.
    { rel: 'icon', href: ico.path, sizes: `${ico.size}x${ico.size}` },
    { rel: 'icon', href: svg.path, type: 'image/svg+xml' },
    {
      rel: 'icon',
      href: rasterFavicon.path,
      type: 'image/png',
      sizes: `${rasterFavicon.size}x${rasterFavicon.size}`,
    },
    { rel: 'apple-touch-icon', href: apple.path },
    { rel: 'manifest', href: WEBMANIFEST_PATH },
  ];
}

const linkTag = ({ rel, href, type, sizes }: IconHeadLink) =>
  `<link rel="${rel}" href="${href}"${type ? ` type="${type}"` : ''}${sizes ? ` sizes="${sizes}"` : ''} />`;

export function renderIconHeadBlock({
  shortName,
  themeColor,
  edgeToEdge = false,
  indent = '    ',
}: IconHeadBlockInput): string {
  const lines = [
    ICON_BLOCK_BEGIN,
    '',
    '<!-- Browser chrome / iOS standalone status bar. EXACTLY ONE tag, and NO `media`',
    '     attribute: the UA uses the FIRST theme-color whose media matches, so a',
    '     light/dark pair would make every applyTheme() update silently dead for',
    '     dark-mode users AND follow the OS rather than the in-app mode setting.',
    '     This value is the light page ground, which is also what a JS-disabled',
    '     browser actually renders. theme-boot.js rewrites it before first paint and',
    '     applyTheme() keeps it in sync after — see',
    '     packages/react-ui/src/theme/theme-color.ts. -->',
    `<meta name="theme-color" content="${themeColor}" />`,
    '',
    ...iconHeadLinks().map(linkTag),
    '',
    '<!-- Both capability metas: iOS reads only the apple- prefixed one, and Chrome',
    '     logs a deprecation warning unless the unprefixed one is present.',
    ...(edgeToEdge
      ? [
          '     status-bar-style is `black-translucent`: the page reaches under the clock',
          '     and the home indicator and paints both in its own theme, which the',
          '     manifest colours iOS paints there otherwise cannot follow. It needs',
          '     `viewport-fit=cover` and a top env(safe-area-inset-top) on every',
          '     surface at the top edge. -->',
        ]
      : [
          '     status-bar-style is `default`, NOT `black-translucent` — the latter puts',
          '     content under the clock, which needs `viewport-fit=cover` plus a top',
          '     env(safe-area-inset-top) that this app shell does not have. -->',
        ]),
    '<meta name="mobile-web-app-capable" content="yes" />',
    '<meta name="apple-mobile-web-app-capable" content="yes" />',
    `<meta name="apple-mobile-web-app-status-bar-style" content="${edgeToEdge ? 'black-translucent' : 'default'}" />`,
    // Separate from <title>: SPAs mutate document.title per route, which would label the icon.
    `<meta name="apple-mobile-web-app-title" content="${shortName}" />`,
    ICON_BLOCK_END,
  ];

  const block = lines.map((line) => (line === '' ? '' : indent + line)).join('\n');

  // Asserted by `gen-spa-headers.mjs --check`; an inline script here fails that oracle instead.
  if (/<script/i.test(block)) {
    throw new Error(
      "renderIconHeadBlock produced a <script>. The SPA CSP has no 'unsafe-inline' in " +
        'script-src, so it would never execute.'
    );
  }
  return block;
}

export type IconHeadInjection =
  | { readonly outcome: 'unchanged'; readonly html: string }
  | { readonly outcome: 'inserted'; readonly html: string }
  | { readonly outcome: 'replaced'; readonly html: string };

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at === -1) return count;
    count += 1;
    from = at + needle.length;
  }
}

/**
 * Put `block` into `html` before the first head `<script>`, since `theme-boot.js` reads the meta
 * at parse time. Damaged markers throw rather than repair.
 */
export function injectIconHeadBlock(html: string, block: string): IconHeadInjection {
  const begins = countOccurrences(html, ICON_BLOCK_BEGIN);
  const ends = countOccurrences(html, ICON_BLOCK_END);

  if (begins > 1 || ends > 1) {
    throw new Error(
      `injectIconHeadBlock: found ${begins} BEGIN and ${ends} END markers. Delete the extra ` +
        'generated block(s), then re-run `pnpm run gen:app-icons`.'
    );
  }
  if (begins !== ends) {
    throw new Error(
      'injectIconHeadBlock: the generated app-icon markers are damaged (found ' +
        `${begins} BEGIN and ${ends} END). Restore both markers or delete the block ` +
        'entirely, then re-run `pnpm run gen:app-icons`.'
    );
  }

  if (begins === 1) {
    const start = html.indexOf(ICON_BLOCK_BEGIN);
    const endAt = html.indexOf(ICON_BLOCK_END);
    if (endAt < start) {
      throw new Error(
        'injectIconHeadBlock: the END marker precedes the BEGIN marker. Delete the block ' +
          'entirely, then re-run `pnpm run gen:app-icons`.'
      );
    }
    // Swallow the marker line's own indentation so the replacement controls it.
    const lineStart = html.lastIndexOf('\n', start) + 1;
    const stop = endAt + ICON_BLOCK_END.length;
    const next = html.slice(0, lineStart) + block + html.slice(stop);
    return next === html ? { outcome: 'unchanged', html } : { outcome: 'replaced', html: next };
  }

  const headClose = html.indexOf('</head>');
  if (headClose === -1) {
    throw new Error('injectIconHeadBlock: no </head> in the document — nowhere to put the block.');
  }
  const firstScript = html.indexOf('<script', 0);
  const anchor = firstScript !== -1 && firstScript < headClose ? firstScript : headClose;
  const lineStart = html.lastIndexOf('\n', anchor) + 1;
  const indent = html.slice(lineStart, anchor);

  return {
    outcome: 'inserted',
    html: `${html.slice(0, lineStart)}${block}\n${indent}${html.slice(anchor)}`,
  };
}
