/**
 * The XSS battery: each payload creates no dangerous element and no `on*` attribute,
 * and survives as visible text.
 * The lint rule blocks innerHTML; `readFileSync` would fail `tsc` (no `@types/node` here).
 */
import { beforeAll, describe, it, expect } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { MarkdownView } from '../../src/markdown/MarkdownView';

// A cold KaTeX import on a busy machine outlasts `waitFor`'s one second, so it is paid for here.
beforeAll(() => import('../../src/markdown/katex'));

const DANGEROUS = 'script,img,iframe,object,embed,svg,link,style,form';

/** Every attribute in the subtree, so an `on*` handler cannot hide on a child. */
function allAttributeNames(root: HTMLElement): string[] {
  const names: string[] = [];
  for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) {
    for (const attr of Array.from(el.attributes)) names.push(attr.name);
  }
  return names;
}

const PAYLOADS = [
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '<div onclick="alert(1)">x</div>',
  '<iframe src=javascript:alert(1)></iframe>',
  '<svg/onload=alert(1)>',
  '<object data="javascript:alert(1)"></object>',
  '<form action="https://evil.example"><input name="a"></form>',
  '<style>body{display:none}</style>',
  '[x](javascript:alert(1))',
  '[x](JaVaScRiPt:alert(1))',
  '[x](  javascript:alert(1))',
  '[x](data:text/html,<script>alert(1)</script>)',
  '[x](vbscript:msgbox)',
  '![x](javascript:alert(1))',
  '![x](https://evil.example/beacon.png)',
];

describe('MarkdownView never renders markup from its source', () => {
  it.each(PAYLOADS)('neutralizes %s', (payload) => {
    const { container } = render(<MarkdownView text={payload} />);

    expect(container.querySelector(DANGEROUS)).toBeNull();
    expect(allAttributeNames(container).filter((n) => /^on/i.test(n))).toEqual([]);
  });

  it('renders a script payload as visible text rather than dropping it', () => {
    const { container } = render(<MarkdownView text="<script>alert(1)</script>" />);
    expect(container.textContent).toContain('<script>alert(1)</script>');
  });

  it('keeps a rejected link as text, with no anchor at all', () => {
    const { container } = render(<MarkdownView text="[click me](javascript:alert(1))" />);
    expect(container.querySelector('a')).toBeNull();
    expect(container.textContent).toContain('click me');
  });

  it('renders an accepted link with rel="noopener noreferrer" and target="_blank"', () => {
    const { container } = render(<MarkdownView text="[docs](https://example.com)" />);
    const anchor = container.querySelector('a');
    expect(anchor?.getAttribute('href')).toBe('https://example.com');
    expect(anchor?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(anchor?.getAttribute('target')).toBe('_blank');
  });

  it('renders a bare URL and a bold link as anchors', () => {
    const { container } = render(
      <MarkdownView text="Try https://a.com/x. Or **[b](https://b.com)**" />
    );
    const hrefs = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['https://a.com/x', 'https://b.com']);
    expect(container.querySelector('strong a')?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('escapes markup inside inline code', () => {
    const { container } = render(<MarkdownView text="use `<script>` carefully" />);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('code')?.textContent).toBe('<script>');
  });

  it('escapes markup inside a fenced block', () => {
    const { container } = render(<MarkdownView text={'```\n<script>alert(1)</script>\n```'} />);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('pre')?.textContent).toContain('<script>');
  });

  it('escapes markup inside a table cell', () => {
    const md = '| a |\n| --- |\n| <img src=x onerror=alert(1)> |';
    const { container } = render(<MarkdownView text={md} />);
    expect(container.querySelector('img')).toBeNull();
    expect(allAttributeNames(container).filter((n) => /^on/i.test(n))).toEqual([]);
    expect(container.textContent).toContain('onerror');
  });

  it('never renders an image, even from a well-formed relative path', () => {
    const { container } = render(<MarkdownView text="![Weekly volume](assets/chart-0.png)" />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('Weekly volume');
  });
});

/**
 * Hostile TeX through `Math.tsx`, the one HTML injection point: each payload must reach KaTeX
 * and be refused every command that would emit a link, image, class, style, id or data attribute.
 */
const HOSTILE_TEX = [
  '\\href{javascript:alert(1)}{x}',
  '\\url{javascript:alert(1)}',
  '\\htmlClass{x}{y}',
  '\\htmlData{onclick=alert(1)}{y}',
  '\\htmlStyle{background:url(javascript:alert(1))}{y}',
  '\\htmlId{x}{y}',
  '\\includegraphics{https://evil.example/beacon.png}',
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
];

const NEVER_FROM_TEX = 'script,img,a,iframe,object,embed,link,style,form';

function allAttributeValues(root: HTMLElement): string[] {
  return [root, ...Array.from(root.querySelectorAll('*'))].flatMap((el) =>
    Array.from(el.attributes).map((attr) => attr.value)
  );
}

describe('the KaTeX island never renders markup from hostile TeX', () => {
  const cases = HOSTILE_TEX.flatMap((tex) => [`$${tex}$`, `$$${tex}$$`, `$$\n${tex}\n$$`]);

  it.each(cases)('neutralizes %s', async (source) => {
    const { container } = render(<MarkdownView text={source} />);
    await waitFor(() => expect(container.querySelector('.katex, .katex-error')).not.toBeNull());

    expect(container.querySelector(NEVER_FROM_TEX)).toBeNull();
    expect(allAttributeNames(container).filter((n) => /^on/i.test(n))).toEqual([]);
    expect(allAttributeNames(container).filter((n) => /^(id|data-)/i.test(n))).toEqual([]);
    // KaTeX sets its own inline heights; `\htmlStyle` must add nothing to them.
    expect(allAttributeValues(container).filter((v) => /javascript:|background/i.test(v))).toEqual(
      []
    );
    expect(container.querySelector('[class~="x"]')).toBeNull();
  });
});
