// Splits a line, then each emphasis span's inside with no emphasis arm, so spans never nest.

/** `href` has already passed `safeHref`. */
export type LinkToken = { type: 'link'; text: string; href: string };

/** Obsidian's `[[target]]`, `[[target|text]]` or `[[target#heading]]`: a note named, not a URL. */
export type WikiLinkToken = { type: 'wikilink'; target: string; text: string };

type TextToken = { type: 'text'; value: string };

/** TeX source, rendered by `Math.tsx` — the one place that turns it into markup. */
type MathToken = { type: 'math'; value: string; display: boolean };

type SpanChild =
  TextToken | { type: 'code'; value: string } | MathToken | LinkToken | WikiLinkToken;

/** `children` is present when a span's inside holds more than its plain `value`. */
export type InlineToken =
  | SpanChild
  | { type: 'strong'; value: string; children?: SpanChild[] }
  | { type: 'em'; value: string; children?: SpanChild[] }
  | { type: 'strike'; value: string; children?: SpanChild[] };

const SAFE_SCHEMES = new Set(['http:', 'https:', 'mailto:']);

// Controls are stripped first: browsers ignore them, so `java\x00script:` would pass.
export function safeHref(raw: string): string | null {
  // eslint-disable-next-line no-control-regex -- stripping C0 controls is the point
  const cleaned = raw.replace(/[\x00-\x1f\x7f]/g, '').trim();
  if (cleaned === '') return null;

  try {
    const url = new URL(cleaned);
    return SAFE_SCHEMES.has(url.protocol) ? cleaned : null;
  } catch {
    return null;
  }
}

// Single `$` follows Pandoc's rule, which KaTeX lacks: `$5 and $10` stays prices, not math.
// An unpaired `$` matches nothing, so a streaming reply shows it as text until it closes.
const DISPLAY_MATH = /(?<!\\)\$\$(?:\\[\s\S]|[^$\\])+?\$\$/.source;
const INLINE_MATH = /(?<![\\$])\$(?![\s$])(?:\\[\s\S]|[^$\\])*?(?<!\s)\$(?![\d$])/.source;
/** A person's `$$` is math only tight to its content: `kill $$ $$` is a shell's process id. */
const TIGHT_DISPLAY_MATH = /(?<!\\)\$\$(?![\s$])(?:\\[\s\S]|[^$\\])+?(?<!\s)\$\$/.source;
const PAREN_MATH = /(?<!\\)\\\((?!\s)(?:[^\\\n]|\\(?!\)))+?(?<!\s)\\\)/.source;
/** A link or image; the target may hold one level of balanced parentheses, as Wikipedia URLs do. */
const LINK = /!?\[[^\]\n]*\]\((?:[^()\s]|\([^()\s]*\))*(?:\s+"[^"\n]*")?\)/.source;
const AUTOLINK = /<https?:\/\/[^\s<>]+>|https?:\/\/[^\s<>]+/.source;
const CODE = /`[^`]+`/.source;
// `_` opens emphasis only at a word boundary, so `my_notes` in a URL stays text.
const MARKUP = [
  /\*\*[^*]+\*\*/.source,
  /(?<![A-Za-z0-9_])__[^_]+__(?![A-Za-z0-9_])/.source,
  /~~[^~]+~~/.source,
  CODE,
  LINK,
  AUTOLINK,
  /\*[^*\n]+\*/.source,
  /(?<![A-Za-z0-9_])_[^_\n]+_(?![A-Za-z0-9_])/.source,
].join('|');
const SCOPE_MARKUP = { line: MARKUP, span: [CODE, LINK, AUTOLINK].join('|') };

// Longest delimiter first, so `$$` beats `$` and `**` beats `*`. The leading `!?` on the link arm
// makes an image match, so it can be downgraded to text instead of leaving a stray `!`.
const WIKILINK = /\[\[[^[\]\n|#]+(?:#[^[\]\n|]*)?(?:\|[^[\]\n]*)?\]\]/.source;
const WIKILINK_PARTS = /^\[\[([^[\]\n|#]+)(?:#[^[\]\n|]*)?(?:\|([^[\]\n]*))?\]\]$/;

type MathMode = 'off' | 'literal' | 'all';

const MATH_ARMS: Record<MathMode, string[]> = {
  off: [],
  literal: [TIGHT_DISPLAY_MATH],
  all: [DISPLAY_MATH, PAREN_MATH, INLINE_MATH],
};

type Reading = { math: MathMode; wikiLinks: boolean };

const SPLITTERS = new Map<string, RegExp>();
function splitter({ math, wikiLinks }: Reading, scope: keyof typeof SCOPE_MARKUP): RegExp {
  const key = `${math}:${wikiLinks}:${scope}`;
  let found = SPLITTERS.get(key);
  if (!found) {
    const arms = [...(wikiLinks ? [WIKILINK] : []), ...MATH_ARMS[math]];
    found = new RegExp(`(${[...arms, SCOPE_MARKUP[scope]].join('|')})`, 'g');
    SPLITTERS.set(key, found);
  }
  return found;
}

const DISPLAY_MATH_PART = /^\$\$([\s\S]+)\$\$$/;
const INLINE_MATH_PART = /^(?:\$([\s\S]+)\$|\\\(([\s\S]+)\\\))$/;

const LINK_PARTS = new RegExp(
  `^(!?)\\[([^\\]\\n]*)\\]\\(((?:[^()\\s]|\\([^()\\s]*\\))*)(?:\\s+"[^"\\n]*")?\\)$`
);

function linkToken(part: string): TextToken | LinkToken {
  const match = LINK_PARTS.exec(part);
  if (!match) return { type: 'text', value: part };

  const [, bang, text, target] = match;

  // Images render as text: a model-authored image URL leaks read time and referrer.
  if (bang === '!') return { type: 'text', value: text };

  const href = safeHref(target);
  return href === null ? { type: 'text', value: part } : { type: 'link', text, href };
}

const DELIMITERS: ReadonlyArray<{ open: string; type: 'strong' | 'em' | 'strike' }> = [
  { open: '**', type: 'strong' },
  { open: '__', type: 'strong' },
  { open: '~~', type: 'strike' },
  { open: '*', type: 'em' },
  { open: '_', type: 'em' },
];

const LINK_PART = new RegExp(`^(?:${LINK})$`);
const AUTOLINK_PART = new RegExp(`^(?:${AUTOLINK})$`);

const TRAILING_PUNCTUATION: ReadonlySet<string> = new Set('.,;:!?\'"*_~');

function bareUrlEnd(url: string): number {
  let unopened = url.split(')').length - url.split('(').length;
  let end = url.length;
  for (; end > 0; end--) {
    const last = url[end - 1];
    if (TRAILING_PUNCTUATION.has(last)) continue;
    if (last !== ')' || unopened <= 0) break;
    unopened--;
  }
  return end;
}

/** Hands trailing punctuation and an unopened `)` back to the text, as CommonMark does. */
function autolinkTokens(part: string): Array<TextToken | LinkToken> {
  const angled = part.startsWith('<') && part.endsWith('>');
  const end = angled ? part.length : bareUrlEnd(part);
  const url = angled ? part.slice(1, -1) : part.slice(0, end);
  const rest = part.slice(end);
  const href = safeHref(url);
  if (href === null) return [{ type: 'text', value: part }];
  const link: LinkToken = { type: 'link', text: url, href };
  return rest === '' ? [link] : [link, { type: 'text', value: rest }];
}

function mathToken(part: string): MathToken | null {
  const display = DISPLAY_MATH_PART.exec(part);
  if (display) return { type: 'math', value: display[1], display: true };
  const inline = INLINE_MATH_PART.exec(part);
  return inline ? { type: 'math', value: inline[1] ?? inline[2], display: false } : null;
}

function childTokens(part: string, wikiLinks: boolean): SpanChild[] | null {
  const wiki = wikiLinks ? WIKILINK_PARTS.exec(part) : null;
  if (wiki) {
    const target = wiki[1].trim();
    return [{ type: 'wikilink', target, text: wiki[2]?.trim() || target }];
  }
  if (LINK_PART.test(part)) return [linkToken(part)];
  if (AUTOLINK_PART.test(part)) return autolinkTokens(part);
  const math = mathToken(part);
  if (math) return [math];
  const code = part.length > 2 && part.startsWith('`') && part.endsWith('`');
  return code ? [{ type: 'code', value: part.slice(1, -1) }] : null;
}

/** `split` alternates gap and match, so an even index is text, where `\$` becomes `$`. */
const gap = (part: string): TextToken => ({ type: 'text', value: part.replace(/\\\$/g, '$') });

function spanChildren(value: string, reading: Reading): SpanChild[] {
  return value.split(splitter(reading, 'span')).flatMap((part, i): SpanChild[] => {
    if (part === '') return [];
    if (i % 2 === 0) return [gap(part)];
    return childTokens(part, reading.wikiLinks) ?? [{ type: 'text', value: part }];
  });
}

function spanToken(part: string, reading: Reading): InlineToken {
  for (const { open, type } of DELIMITERS) {
    const wrapped = part.length > open.length * 2 && part.startsWith(open) && part.endsWith(open);
    if (wrapped) {
      const value = part.slice(open.length, -open.length);
      const children = spanChildren(value, reading);
      const plain =
        children.every((child): child is TextToken => child.type === 'text') &&
        children.map((child) => child.value).join('') === value;
      return plain ? { type, value } : { type, value, children };
    }
  }
  return { type: 'text', value: part };
}

/** Wikilinks are read only when asked for. With `literalDollar`, only a tight `$$` is math. */
export function parseInline(
  text: string,
  {
    math = true,
    literalDollar = false,
    wikiLinks = false,
  }: { math?: boolean; literalDollar?: boolean; wikiLinks?: boolean } = {}
): InlineToken[] {
  if (text === '') return [];
  const reading: Reading = { math: !math ? 'off' : literalDollar ? 'literal' : 'all', wikiLinks };
  return text.split(splitter(reading, 'line')).flatMap((part, i): InlineToken[] => {
    if (part === '') return [];
    if (i % 2 === 0) return [gap(part)];
    return childTokens(part, wikiLinks) ?? [spanToken(part, reading)];
  });
}
