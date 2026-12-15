// Line scanner: anything it does not recognize is a paragraph, and it never throws.
// Returns data, not JSX, so the branch-dense half runs without a DOM.
// Images are dropped (see `inline.ts`) and nested lists are flattened to siblings.

export type MdBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; start: number; items: string[] }
  | { type: 'quote'; text: string }
  | { type: 'code'; text: string; lang?: string }
  | { type: 'table'; header: string[]; rows: string[][] }
  /** A `:::`-fenced directive. Rendered as nothing: no directive kind is registered. */
  | { type: 'directive'; name: string; raw: string }
  /** `$$`- or `\[`-fenced TeX. `complete` is false while a reply's `$$` has not closed. */
  | { type: 'math'; tex: string; complete: boolean }
  | { type: 'rule' };

const HEADING = /^(#{1,6})\s+(.*)$/;
const BULLET = /^[ \t]*[-*+][ \t]+(.*)$/;
const ORDERED = /^[ \t]*(\d{1,9})[.)][ \t]+(.*)$/;
const QUOTE = /^[ \t]*>[ \t]?(.*)$/;
const FENCE = /^[ \t]*(```|~~~)[ \t]*(\S*)/;
const DIRECTIVE_OPEN = /^[ \t]*:::+\{([a-z][a-z0-9-]*)\}/;
const DIRECTIVE_CLOSE = /^[ \t]*:::+[ \t]*$/;
const MATH_FENCE = /^[ \t]*\$\$(?!\$)/;
/** A person's `$$` and anyone's `\[` fence is a line of its own: `\[1] Smith` is a bracket. */
const DOLLAR_LINE = /^[ \t]*\$\$[ \t]*$/;
const BRACKET_OPEN = /^[ \t]*\\\[[ \t]*$/;
const BRACKET_CLOSE = /^[ \t]*\\\][ \t]*$/;
const BRACKET_LINE = /^[ \t]*\\\[(.+)\\\][ \t]*$/;
const RULE = /^[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*$/;
const TABLE_DELIM = /^[ \t]*\|?[ \t]*:?-{1,}:?[ \t]*(\|[ \t]*:?-{1,}:?[ \t]*)*\|?[ \t]*$/;

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isTableRow(line: string): boolean {
  return line.includes('|') && line.trim() !== '';
}

/** Consumes lines from `i`, or returns null to pass. One scanner per kind keeps each one
 * under the complexity ceiling of 20. */
type Scanner = (lines: string[], i: number) => { block: MdBlock; next: number } | null;

const scanCode: Scanner = (lines, i) => {
  const fence = FENCE.exec(lines[i]);
  if (!fence) return null;

  const marker = fence[1];
  const lang = fence[2] || undefined;
  const body: string[] = [];
  let j = i + 1;
  while (j < lines.length && !lines[j].trimStart().startsWith(marker)) {
    body.push(lines[j]);
    j++;
  }
  return { block: { type: 'code', text: body.join('\n'), lang }, next: j + 1 };
};

const scanDirective: Scanner = (lines, i) => {
  const open = DIRECTIVE_OPEN.exec(lines[i]);
  if (!open) return null;

  const raw: string[] = [lines[i]];
  let j = i + 1;
  while (j < lines.length && !DIRECTIVE_CLOSE.test(lines[j])) {
    raw.push(lines[j]);
    j++;
  }
  if (j < lines.length) raw.push(lines[j]);
  return { block: { type: 'directive', name: open[1], raw: raw.join('\n') }, next: j + 1 };
};

// One line, or a run up to the next `$$`. An unclosed run is marked incomplete, so a
// streaming reply shows it as text until it closes.
const scanMath: Scanner = (lines, i) => {
  if (!MATH_FENCE.test(lines[i])) return null;

  const rest = lines[i].trim().slice(2);
  const close = rest.indexOf('$$');
  if (close !== -1) {
    if (rest.slice(close + 2).trim() !== '') return null;
    return {
      block: { type: 'math', tex: rest.slice(0, close).trim(), complete: true },
      next: i + 1,
    };
  }

  const body = [rest];
  for (let j = i + 1; j < lines.length; j++) {
    const end = lines[j].indexOf('$$');
    if (end === -1) {
      body.push(lines[j]);
      continue;
    }
    body.push(lines[j].slice(0, end));
    const tail = lines[j].slice(end + 2);
    const block: MdBlock = { type: 'math', tex: body.join('\n').trim(), complete: true };
    if (tail.trim() === '') return { block, next: j + 1 };
    // `lines` is parseBlocks' own array, so rewriting it reaches nothing else.
    lines[j] = tail;
    return { block, next: j };
  }
  return {
    block: { type: 'math', tex: body.join('\n').trim(), complete: false },
    next: lines.length,
  };
};

/** Display math between fence lines of its own; one that never closes is text. */
const fencedMath =
  (open: RegExp, close: RegExp): Scanner =>
  (lines, i) => {
    if (!open.test(lines[i])) return null;
    const end = lines.findIndex((line, j) => j > i && close.test(line));
    if (end === -1) return null;
    const tex = lines
      .slice(i + 1, end)
      .join('\n')
      .trim();
    return { block: { type: 'math', tex, complete: true }, next: end + 1 };
  };

const scanBracketLine: Scanner = (lines, i) => {
  const line = BRACKET_LINE.exec(lines[i]);
  if (!line) return null;
  return { block: { type: 'math', tex: line[1].trim(), complete: true }, next: i + 1 };
};

const scanRule: Scanner = (lines, i) =>
  RULE.test(lines[i]) ? { block: { type: 'rule' }, next: i + 1 } : null;

const scanHeading: Scanner = (lines, i) => {
  const heading = HEADING.exec(lines[i]);
  if (!heading) return null;
  return {
    block: {
      type: 'heading',
      level: heading[1].length as 1 | 2 | 3 | 4 | 5 | 6,
      text: heading[2].trim(),
    },
    next: i + 1,
  };
};

const scanTable: Scanner = (lines, i) => {
  if (!isTableRow(lines[i])) return null;
  if (i + 1 >= lines.length || !TABLE_DELIM.test(lines[i + 1])) return null;

  const header = splitRow(lines[i]);
  const rows: string[][] = [];
  let j = i + 2;
  while (j < lines.length && isTableRow(lines[j])) {
    const cells = splitRow(lines[j]);
    rows.push(Array.from({ length: header.length }, (_, col) => cells[col] ?? ''));
    j++;
  }
  return { block: { type: 'table', header, rows }, next: j };
};

/** An indented line under an item is that item wrapping, unless another block claims it. */
const continuesItem = (line: string, breaks: readonly RegExp[]): boolean =>
  /^ {2,}\S/.test(line) && !breaks.some((re) => re.test(line));

/** A bullet or ordered list, flattened: indentation makes no nesting. */
const listScanner =
  (breaks: readonly RegExp[]): Scanner =>
  (lines, i) => {
    const ordered = ORDERED.exec(lines[i]);
    const bullet = BULLET.exec(lines[i]);
    if (!ordered && !bullet) return null;

    const isOrdered = ordered !== null;
    const start = ordered === null ? 1 : Number(ordered[1]);
    const items: string[] = [];
    let j = i;
    while (j < lines.length) {
      const o = ORDERED.exec(lines[j]);
      const b = BULLET.exec(lines[j]);
      const item = isOrdered ? o?.[2] : b?.[1];
      if (item === undefined) break;
      const parts = [item];
      j++;
      while (j < lines.length && continuesItem(lines[j], breaks)) {
        parts.push(lines[j].trim());
        j++;
      }
      items.push(parts.join(' '));
    }
    return { block: { type: 'list', ordered: isOrdered, start, items }, next: j };
  };

const scanQuote: Scanner = (lines, i) => {
  if (!QUOTE.test(lines[i])) return null;

  const parts: string[] = [];
  let j = i;
  while (j < lines.length) {
    const q = QUOTE.exec(lines[j]);
    if (!q) break;
    parts.push(q[1]);
    j++;
  }
  return { block: { type: 'quote', text: parts.join(' ').trim() }, next: j };
};

// Consecutive lines join into one paragraph, not one `<p>` per soft-wrapped line.
function scanParagraph(
  lines: string[],
  i: number,
  breaks: readonly RegExp[]
): { block: MdBlock; next: number } {
  const parts: string[] = [lines[i].trim()];
  let j = i + 1;
  while (j < lines.length) {
    const line = lines[j];
    if (line.trim() === '' || breaks.some((re) => re.test(line))) break;
    parts.push(line.trim());
    j++;
  }
  return { block: { type: 'paragraph', text: parts.join(' ') }, next: j };
}

const INDENTED = /^ {2,}/;

/** Two or more spaces at a block's start, blank lines inside kept. See `ParseBlocksOptions`. */
const scanIndentedCode: Scanner = (lines, i) => {
  if (!INDENTED.test(lines[i]) || BULLET.test(lines[i]) || ORDERED.test(lines[i])) return null;
  const body: string[] = [];
  let j = i;
  while (j < lines.length && (INDENTED.test(lines[j]) || lines[j].trim() === '')) {
    body.push(lines[j]);
    j++;
  }
  while (body.at(-1)?.trim() === '') body.pop();
  const indents = body.filter((line) => line.trim() !== '').map((line) => line.search(/\S/));
  const shallowest = Math.min(...indents);
  const text = body.map((line) => line.slice(shallowest)).join('\n');
  return { block: { type: 'code', text }, next: j };
};

export interface ParseBlocksOptions {
  /**
   * A document someone wrote, not a model's reply: an indented block is code, and `$$` is text.
   * Off for a reply, whose indentation is rarely meant as code and whose `$$` usually is TeX.
   */
  written?: boolean;
  /** A person's message: a `$$` fence is math only as a line of its own that closes. */
  literalDollar?: boolean;
}

/** The scanners a kind of text reads, and the lines that end its paragraphs: what they claim. */
function modeOf(math: readonly Scanner[], fences: readonly RegExp[], written = false) {
  const breaks = [HEADING, BULLET, ORDERED, QUOTE, FENCE, DIRECTIVE_OPEN, ...fences, RULE];
  // Order matters: fences and directives claim their lines before anything else.
  const scanners = [
    ...(written ? [scanIndentedCode] : []),
    scanCode,
    scanDirective,
    ...math,
    scanRule,
    scanHeading,
    scanTable,
    listScanner(breaks),
    scanQuote,
  ];
  return { scanners, breaks };
}

const BRACKETS = [fencedMath(BRACKET_OPEN, BRACKET_CLOSE), scanBracketLine];
const MODES = {
  reply: modeOf([scanMath, ...BRACKETS], [MATH_FENCE, BRACKET_OPEN, BRACKET_LINE]),
  literal: modeOf(
    [fencedMath(DOLLAR_LINE, DOLLAR_LINE), ...BRACKETS],
    [DOLLAR_LINE, BRACKET_OPEN, BRACKET_LINE]
  ),
  written: modeOf([], [MATH_FENCE], true),
};

// Unterminated fences, directives and `$$` consume to end of input: the renderer streams
// partial input, and without this each partial block would render as stray paragraphs.
export function parseBlocks(markdown: string, options: ParseBlocksOptions = {}): MdBlock[] {
  const { scanners, breaks } = options.written
    ? MODES.written
    : options.literalDollar
      ? MODES.literal
      : MODES.reply;
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: MdBlock[] = [];

  let i = 0;
  while (i < lines.length) {
    if (lines[i].trim() === '') {
      i++;
      continue;
    }

    let claimed: { block: MdBlock; next: number } | null = null;
    for (const scan of scanners) {
      claimed = scan(lines, i);
      if (claimed) break;
    }

    const { block, next } = claimed ?? scanParagraph(lines, i, breaks);
    blocks.push(block);
    i = next;
  }

  return blocks;
}
