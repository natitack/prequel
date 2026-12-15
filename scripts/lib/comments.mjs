// The comments in a source file, read by a real lexer per language, for
// check-code-comments.mjs. docs/code-comments.md says what a comment may say.
import ts from 'typescript';

const SLASH_EXT = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const HASH_FILE = /(\.(sh|bash|ya?ml|toml)$|(^|\/)Dockerfile[^/]*$|(^|\/)\.husky\/[^/.]+$)/;

/** Which extractor reads `rel`, or `null` for a file this module does not read. */
export function languageOf(rel) {
  if (/\.d\.[cm]?ts$/.test(rel)) return null;
  if (SLASH_EXT.test(rel)) return 'js';
  if (rel.endsWith('.json')) return 'json';
  if (HASH_FILE.test(rel)) return 'hash';
  return null;
}

const DIRECTIVE = new RegExp(
  [
    '^eslint-(disable|enable)(-next-line|-line)?\\b',
    '^eslint\\s+[\\w/@-]+:',
    '^@ts-(check|nocheck|expect-error|ignore)\\b',
    '^(prettier-ignore|c8 ignore|v8 ignore|istanbul ignore|@vitest-environment|@vite-ignore)',
    '^(#|@)__PURE__',
    '^<reference ',
    '^@(jsx|jsxImportSource|license|preserve)\\b',
    '^webpackChunkName',
    '^shellcheck ',
    '^(syntax|escape|check)=',
    '^(yaml-language-server|hadolint|gitleaks:allow|nosemgrep|zizmor)',
  ].join('|')
);

/** A tool pragma rather than prose: never counted, never judged, never removed. */
export const isDirective = (text) => DIRECTIVE.test(text.trim());

/** A JSDoc tag that types a `// @ts-check` `.mjs` file, which is code, not prose. */
export const isTypeTag = (text) =>
  /^@(type|typedef|template|callback|satisfies|import|overload)\b|^@(param|returns?|property|prop|this)\s*\{/.test(
    text.trim()
  );

/** The prose of one physical comment line, with its markers removed. */
function proseOf(raw) {
  return raw
    .replace(/^\s*(\/\/+|\/\*+|#+)/, '')
    .replace(/\*+\/\s*$/, '')
    .replace(/^\s*\*(?!\/)/, '')
    .trim();
}

/**
 * Splits a comment that starts on `line` into one entry per physical line. A
 * line whose prose has no letter or digit is decoration (`/**`, `*\/`, a rule
 * of `─`) and is dropped.
 */
function physical(text, line, kind, out) {
  let depth = 0;
  text.split('\n').forEach((raw, i) => {
    const prose = proseOf(raw);
    const inType = depth > 0;
    if (inType || isTypeTag(prose)) {
      for (const ch of prose.replace(/'[^']*'|"[^"]*"|`[^`]*`/g, '')) {
        if (ch === '{') depth++;
        else if (ch === '}') depth = Math.max(0, depth - 1);
      }
    }
    if (!/[\p{L}\p{N}]/u.test(prose)) return;
    const k = isDirective(prose) ? 'directive' : inType || isTypeTag(prose) ? 'type' : kind;
    out.push({ line: line + i, text: prose, kind: k });
  });
}

function lineStarts(src) {
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') starts.push(i + 1);
  return starts;
}

function lineAt(starts, pos) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= pos) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

/** Comment ranges `[pos, end]` in JS or TS, from the parser's own trivia. */
function jsRanges(src, rel) {
  const kind = /\.[jt]sx$/.test(rel) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, false, kind);
  const seen = new Map();
  const take = (ranges) => {
    for (const r of ranges ?? []) seen.set(r.pos, r.end);
  };
  const visit = (node) => {
    take(ts.getLeadingCommentRanges(src, node.pos));
    take(ts.getTrailingCommentRanges(src, node.end));
    for (const child of node.getChildren(sf)) visit(child);
  };
  visit(sf);
  return [...seen].sort((a, b) => a[0] - b[0]);
}

const HEREDOC = /<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/;

/**
 * Whole-line `#` comments outside heredocs, and every line that is comment or
 * shebang rather than code, decoration included.
 */
function hashComments(src) {
  const comments = [];
  const notCode = new Set();
  let heredoc = null;
  src.split('\n').forEach((raw, i) => {
    const t = raw.trim();
    if (heredoc) {
      if (t === heredoc) heredoc = null;
      return;
    }
    if ((i === 0 && t.startsWith('#!')) || t.startsWith('#')) notCode.add(i + 1);
    if (t.startsWith('#') && !(i === 0 && t.startsWith('#!'))) physical(t, i + 1, 'line', comments);
    const m = !t.startsWith('#') && raw.match(HEREDOC);
    if (m) heredoc = m[2];
  });
  return { comments, notCode };
}

/** Every `$comment` string in a JSON value, joined per key, with the line its key sits on. */
function jsonComments(src) {
  let value;
  try {
    value = JSON.parse(src);
  } catch {
    return [];
  }
  const texts = [];
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (k === '$comment') texts.push([x].flat().join(' '));
        else walk(x);
      }
    }
  };
  walk(value);
  const keyLines = [];
  src.split('\n').forEach((l, i) => {
    if (l.includes('"$comment"')) keyLines.push(i + 1);
  });
  return texts.map((text, i) => ({ line: keyLines[i] ?? 1, text, kind: 'json' }));
}

/** Lines that carry something other than comment and whitespace, once `ranges` are blanked. */
function codeLinesOf(src, ranges) {
  const mask = src.split('');
  for (const [pos, end] of ranges) {
    for (let i = pos; i < end; i++) if (mask[i] !== '\n') mask[i] = ' ';
  }
  const lines = new Set();
  mask
    .join('')
    .split('\n')
    .forEach((l, i) => {
      if (l.trim()) lines.add(i + 1);
    });
  return lines;
}

function readHash(src) {
  const { comments, notCode } = hashComments(src);
  const codeLines = new Set();
  const kept = [];
  src.split('\n').forEach((l, i) => {
    if (notCode.has(i + 1)) return;
    if (l.trim()) codeLines.add(i + 1);
    kept.push(l);
  });
  return { lang: 'hash', comments, codeLines, code: kept.join('\n') };
}

/**
 * A file's comments and the shape of its code.
 *
 * `comments` holds one entry per physical line of prose, `{ line, text, kind }`, kind being
 * `line`, `block`, `doc`, `directive`, `type` or `json`. `codeLines` holds the lines
 * that carry code, and `code` is the source with every comment removed.
 */
export function readComments(rel, src) {
  const lang = languageOf(rel);
  if (!lang) return null;
  if (lang === 'json')
    return { lang, comments: jsonComments(src), codeLines: new Set(), code: src };
  if (lang === 'hash') return readHash(src);
  const ranges = jsRanges(src, rel);
  const starts = lineStarts(src);
  const comments = [];
  let code = '';
  let at = 0;
  for (const [pos, end] of ranges) {
    const text = src.slice(pos, end);
    const kind = text.startsWith('/**') ? 'doc' : text.startsWith('/*') ? 'block' : 'line';
    physical(text, lineAt(starts, pos), kind, comments);
    code += src.slice(at, pos);
    at = end;
  }
  code += src.slice(at);
  const codeLines = codeLinesOf(src, ranges);
  return { lang, comments, codeLines, code };
}

/** The code with comments and all whitespace removed: equal exactly when only comments changed. */
export function codeSignature(rel, src) {
  const r = readComments(rel, src);
  if (!r) return src;
  if (r.lang === 'json') {
    try {
      return JSON.stringify(JSON.parse(src), (k, v) => (k === '$comment' ? undefined : v));
    } catch {
      return src;
    }
  }
  return r.code.replace(/\s+/g, '');
}
