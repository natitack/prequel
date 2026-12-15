#!/usr/bin/env node
// check-code-comments.mjs: how much of a file its comments may be, and what they may say, by
// docs/code-comments.md. Rules and rollout: docs/oracles.md#code-comments.
//   comments:check                       every rule, on every tracked file
//   comments:check -- --changed <base>   only the files changed since <base> (pre-push)
//   comments:check -- --strict <path>…   every rule armed under each path
//   comments:check -- --same-code <ref>  only comments changed since <ref>'s merge base
//   comments:check -- --report | --json
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { codeSignature, isDirective, languageOf, readComments } from '../lib/comments.mjs';
import { areaOf, workspaceRoots } from '../lib/workspace-roots.mjs';

const LEDGER = 'config/doc-oracle.json';
const ALL = ['K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7', 'K8', 'K9', 'K10'];
const WHOLE_FILE = new Set(['K1', 'K2']);
const PROSE = new Set(['line', 'block', 'doc', 'shown', 'json']);
const GUIDE = 'docs/code-comments.md';

/** Generated code, fixtures and prompt payload: their comments belong to someone else. */
export const EXCLUDED = [
  /\.gen\.[cm]?[jt]s$/,
  /^\.agents\/recipes\//,
  /(^|\/)(fixtures|__fixtures__|testdata|__snapshots__)\//,
  /(^|\/)(package|tsconfig[\w.-]*|pnpm-lock)\.json$/,
];

export const isScanned = (rel) => languageOf(rel) !== null && !EXCLUDED.some((re) => re.test(rel));

/** Prose with code spans, URLs, paths, shell variables and quoted strings removed. */
export function stripCode(text) {
  return text
    .replace(/`[^`]*`/g, ' ')
    .replace(/\bhttps?:\/\/\S+/g, ' ')
    .replace(/\$\{?\w+\}?/g, ' ')
    .replace(/[\w.@~-]*[\w-][./][\w./-]*\w(#[\w-]+)?/g, ' ')
    .replace(/'[^'\n]*'|"[^"\n]*"/g, ' ')
    .replace(/\b(TODO|FIXME)\(#\d+\):?/g, ' ');
}

const MONTH =
  '(January|February|March|April|May|June|July|August|September|October|November|December)';

const HISTORY = [
  '(?<!\\b(?:is|are|be|been|being|was|were|gets?|got)\\s+)\\bused to\\b',
  '\\bpreviously\\b',
  '\\bformerly\\b',
  '\\boriginally\\b',
  '\\bhistorically\\b',
  '\\bin the past\\b',
  '\\bat the time\\b',
  '\\bhas since\\b',
  '\\bwas renamed\\b',
  '\\blived in\\b',
  '\\b(raised|lowered|bumped) from\\b',
  '\\bwe (added|changed|removed|moved|switched|used|tried|found|decided)\\b',
  '\\buntil recently\\b',
  '\\bthe (comment|entry) (this|that) replaces\\b',
  '\\bthe previous (comment|version)\\b',
].join('|');

const NOT_PASSIVE = '(?<!\\b(?:is|are|be|been|being|gets?)\\s+)';

const INCIDENT = [
  '\\b(caught|spotted|noticed) by\\b',
  '\\bfound by (an? |the )?(agent|review|reviewer|eslint|accident|chance|hand|reading)\\b',
  '\\bbit us\\b',
  '\\bthe bug (was|where|that)\\b',
  `${NOT_PASSIVE}\\bsilently (broke|matched|dropped|passed|skipped|failed|ignored|lost|hid)\\b`,
  '\\bpost-?mortem\\b',
].join('|');

const ORDER_START =
  /^(?:(?:NOTE|IMPORTANT|WARNING|CAUTION|ATTENTION)\b|(?:note that|note:|do not|don't|never|always|make sure|be sure|remember|you must|you should|please)\b)/i;
const ORDER_ANYWHERE =
  /\b(?:agents?|llms?|the model|claude|you) (?:must|should|need to|have to)\b|\bif you(?:'re| are) an? (?:agent|llm|ai|model)\b/i;

/**
 * The content rules, each judged on one line of prose. `opens` lists the sentences the line
 * begins.
 */
export const CONTENT = {
  K3: {
    test: (raw, prose) =>
      /\b20\d\d-[01]\d-[0-3]\d\b/.test(prose) ||
      new RegExp(`\\b${MONTH} 20\\d\\d\\b`).test(prose) ||
      /\brun\s+#?\d{9,}\b|\/actions\/runs\/\d+/.test(raw),
    msg: 'a date or a CI run id.',
    fix: 'A series belongs in observability-worker and a date in git log. Keep the number only if it sizes the code beside it.',
  },
  K4: {
    test: (raw, prose) => new RegExp(HISTORY, 'i').test(prose),
    msg: 'history: what the code used to be, or how it changed.',
    fix: 'State what is true now. The story is in git log and the pull request.',
  },
  K5: {
    test: (raw, prose) =>
      /(^|[\s([,;])#\d{2,}\b/.test(prose) ||
      /\bPR\s*#?\d+|\bpull request #?\d+/i.test(prose) ||
      /github\.com\/[\w.-]+\/[\w.-]+\/(pull|issues)\/\d+/.test(raw),
    msg: 'an issue or pull-request reference.',
    fix: 'Say the reason itself. An open follow-up is `TODO(#N): …`; anything else is archaeology git log already carries.',
  },
  K6: {
    test: (raw, prose) => new RegExp(INCIDENT, 'i').test(prose),
    msg: 'an incident story: how a bug was found or what went wrong once.',
    fix: 'Keep the rule the incident taught, as a consequence; drop the story.',
  },
  K7: {
    test: (raw, prose, opens) =>
      opens.some((s) => ORDER_START.test(s)) || ORDER_ANYWHERE.test(prose),
    msg: 'an order to the reader.',
    fix: 'Write the consequence instead: "changing `x` breaks `y`". A rule that must hold belongs in a test or an oracle.',
  },
  K8: {
    test: (raw, prose, opens, acronyms) =>
      [...prose.matchAll(/\b[A-Z]{3,}\b/g)].some(
        (m) => !acronyms.has(m[0]) && !/^(TODO|FIXME|XXX|HACK)$/.test(m[0])
      ),
    msg: 'capitals used for emphasis.',
    fix: 'Put an identifier in backticks and write any other word in lower case. An acronym this rule should know goes in `comments.acronyms`.',
  },
  K9: {
    test: (raw) => /^(TODO|FIXME|XXX|HACK)\b/.test(raw) && !/^(TODO|FIXME)\(#\d+\):/.test(raw),
    msg: 'a to-do with no issue.',
    fix: 'Open an issue and write `TODO(#N): …`, or do it now.',
  },
};

/** Sentences a prose line begins: its start after a line that ended one, and any after `. `. */
export function openings(text, prevText) {
  const out = [];
  if (prevText === null || /[.!?:]$/.test(prevText.trim())) out.push(text);
  for (const m of text.matchAll(/[.!?]\s+(?=\S)/g)) out.push(text.slice(m.index + m[0].length));
  return out;
}

/** Runs of consecutive comment-only lines; a decoration line neither counts nor breaks one. */
export function commentRuns(comments, codeLines, srcLines) {
  const prose = new Set(comments.filter((c) => PROSE.has(c.kind)).map((c) => c.line));
  const runs = [];
  let cur = null;
  for (let n = 1; n <= srcLines.length; n++) {
    if (prose.has(n) && !codeLines.has(n)) {
      if (!cur) runs.push((cur = { start: n, lines: 0, end: n }));
      cur.lines++;
      cur.end = n;
    } else if (codeLines.has(n) || !srcLines[n - 1].trim() || prose.has(n)) cur = null;
  }
  return runs;
}

/** Prose K2 does not count: JSON, and a doc a page displays. */
const UNCOUNTED = new Set(['json', 'shown']);

/** The JSDoc above each `export function` is `shown`: under `displayedDocs`, a page renders it. */
function markShown(comments, src) {
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') starts.push(i + 1);
  const lineOf = (pos) => starts.findLastIndex((s) => s <= pos) + 1;
  const spans = [...src.matchAll(/\/\*\*[\s\S]*?\*\/(?=\s*export function )/g)].map((m) => [
    lineOf(m.index),
    lineOf(m.index + m[0].length - 1),
  ]);
  for (const c of comments) {
    if (c.kind === 'doc' && spans.some(([a, b]) => c.line >= a && c.line <= b)) c.kind = 'shown';
  }
}

/** What K2 allows a file, and what it has. */
export function density(comments, codeLines, { percent, floor }) {
  const lines = new Set(
    comments.filter((c) => PROSE.has(c.kind) && !UNCOUNTED.has(c.kind)).map((c) => c.line)
  );
  const allowed = Math.max(floor, Math.ceil((percent / 100) * codeLines.size));
  return { comment: lines.size, code: codeLines.size, allowed };
}

/** The content-rule ids a prose line breaks. */
export function contentFindings(text, prevText, acronyms) {
  const prose = stripCode(text);
  const opens = openings(prose, prevText === null ? null : stripCode(prevText));
  return Object.entries(CONTENT)
    .filter(([, r]) => r.test(text, prose, opens, acronyms))
    .map(([id]) => id);
}

/** Every rule one file breaks, as `{ id, line, msg, fix }`. */
export function judgeFile(rel, src, cfg) {
  const r = readComments(rel, src);
  if (!r) return { findings: [], stats: null };
  if (r.lang === 'js' && inAreas(rel, cfg.displayedDocs)) markShown(r.comments, src);
  const out = [];
  const srcLines = src.split('\n');
  if (r.lang === 'json') {
    for (const c of r.comments) {
      if (c.text.length > cfg.jsonCommentMaxChars) {
        const msg = `a ${c.text.length}-character \`$comment\`, over ${cfg.jsonCommentMaxChars}.`;
        out.push(finding('K1', c.line, msg));
      }
    }
  } else {
    for (const run of commentRuns(r.comments, r.codeLines, srcLines)) {
      if (run.lines > cfg.blockMaxLines) {
        const msg = `a ${run.lines}-line comment block, over ${cfg.blockMaxLines}.`;
        out.push({ ...finding('K1', run.start, msg), end: run.end });
      }
    }
    for (const c of r.comments) {
      const line = srcLines[c.line - 1] ?? '';
      if (c.kind === 'directive' || r.codeLines.has(c.line) || line.length <= cfg.maxWidth)
        continue;
      if (/\S{50,}/.test(line)) continue;
      out.push(
        finding('K10', c.line, `a ${line.length}-column comment line, over ${cfg.maxWidth}.`)
      );
    }
    const d = density(r.comments, r.codeLines, cfg);
    if (d.comment > d.allowed) {
      out.push(
        finding(
          'K2',
          1,
          `${d.comment} comment lines against ${d.code} lines of code; ${d.allowed} allowed.`
        )
      );
    }
  }
  let prev = null;
  let prevLine = -1;
  for (const c of r.comments) {
    if (!PROSE.has(c.kind)) {
      prev = null;
      continue;
    }
    const before = c.line === prevLine + 1 ? prev : null;
    for (const id of contentFindings(c.text, before, cfg.acronyms)) {
      out.push(finding(id, c.line, CONTENT[id].msg));
    }
    prev = c.text;
    prevLine = c.line;
  }
  const stats = r.lang === 'json' ? null : density(r.comments, r.codeLines, cfg);
  return { findings: out, stats };
}

function finding(id, line, msg) {
  const fix =
    id === 'K1'
      ? `Condense it to the reason the code cannot show. A longer account goes in the doc that owns the topic, with a one-line pointer here. ${GUIDE}`
      : id === 'K2'
        ? `Delete comments that restate the code, then history, then anything a doc already says. ${GUIDE}`
        : id === 'K10'
          ? `Wrap it at the width prettier uses for code. A comment packed onto one line still counts as all of its prose. ${GUIDE}`
          : `${CONTENT[id].fix} ${GUIDE}`;
  return { id, line, msg, fix };
}

// ── git ──────────────────────────────────────────────────────────────────────

const REPO = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const git = (args) =>
  execFileSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });

export function defaultBase(env = process.env) {
  return env.GITHUB_BASE_REF ? `origin/${env.GITHUB_BASE_REF}` : 'origin/main';
}

function mergeBase(base) {
  try {
    return git(['merge-base', base, 'HEAD']).trim();
  } catch {
    throw new Error(
      `no merge base between ${base} and HEAD, so the lines this branch adds cannot be found. ` +
        `Fetch it (git fetch origin main), or name one with --base <ref>.`
    );
  }
}

/** Line numbers of each file's working-tree lines that are new since `base`'s merge base. */
export function parseAddedLines(diff) {
  const added = new Map();
  let file = null;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) {
      file = line === '+++ /dev/null' ? null : line.slice(6);
      if (file && !added.has(file)) added.set(file, new Set());
      continue;
    }
    const h = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/);
    if (h && file) {
      const start = Number(h[1]);
      const count = h[2] === undefined ? 1 : Number(h[2]);
      for (let i = 0; i < count; i++) added.get(file).add(start + i);
    }
  }
  return added;
}

function addedSince(base) {
  const mb = mergeBase(base);
  const added = parseAddedLines(git(['diff', '-U0', '--no-color', '--no-ext-diff', mb]));
  for (const f of git(['ls-files', '--others', '--exclude-standard']).split('\n').filter(Boolean)) {
    const n = fs.readFileSync(path.join(REPO, f), 'utf8').split('\n').length;
    added.set(f, new Set(Array.from({ length: n }, (_, i) => i + 1)));
  }
  return added;
}

// ── run ──────────────────────────────────────────────────────────────────────

export function loadConfig(ledger) {
  const c = ledger.comments ?? {};
  return {
    blockMaxLines: c.blockMaxLines ?? 8,
    percent: c.densityPercent ?? 10,
    floor: c.densityFloor ?? 4,
    jsonCommentMaxChars: c.jsonCommentMaxChars ?? 400,
    maxWidth: c.maxWidth ?? 100,
    acronyms: new Set(c.acronyms ?? []),
    armedAreas: c.armedAreas ?? null,
    displayedDocs: c.displayedDocs ?? [],
    exemptions: (c.exemptions ?? []).map((e) => ({ ...e, used: 0 })),
  };
}

/** Whether `rel` sits under one of `areas`: a path prefix, or `.` for a file at the root. */
export const inAreas = (rel, areas) =>
  areas.some((a) => (a === '.' ? !rel.includes('/') : rel === a || rel.startsWith(`${a}/`)));

export function run(opts = {}) {
  const ledger = opts.ledger ?? JSON.parse(fs.readFileSync(path.join(REPO, LEDGER), 'utf8'));
  const cfg = loadConfig(ledger);
  const base = opts.base ?? defaultBase();
  const added = opts.added ?? addedSince(base);
  const tracked = git(['ls-files']).split('\n').filter(Boolean);
  let files = tracked.filter(isScanned);
  if (opts.changed) files = files.filter((f) => added.has(f));
  if (opts.paths?.length) files = files.filter((f) => inAreas(f, opts.paths));
  // With no `armedAreas` in the ledger, every rule blocks every file.
  const armedAreas =
    opts.strict || cfg.armedAreas === null
      ? ['.', ...new Set(tracked.map((f) => f.split('/')[0]))]
      : cfg.armedAreas;
  const today = new Date().toISOString().slice(0, 10);
  const findings = [];
  const notices = [];
  const stats = [];

  for (const file of files) {
    let src;
    try {
      src = fs.readFileSync(path.join(REPO, file), 'utf8');
    } catch {
      continue;
    }
    if (src.includes('\0')) continue;
    const judged = judgeFile(file, src, cfg);
    if (judged.stats) stats.push({ file, ...judged.stats });
    const armed = inAreas(file, armedAreas);
    const fresh = added.get(file) ?? new Set();
    for (const f of judged.findings) {
      const ex = cfg.exemptions.find((e) => e.path === file && e.rule === f.id);
      if (ex) {
        ex.used++;
        continue;
      }
      const isNew = WHOLE_FILE.has(f.id)
        ? f.id === 'K1' && [...fresh].some((n) => n >= f.line && n <= (f.end ?? f.line))
        : fresh.has(f.line);
      (armed || isNew ? findings : notices).push({ file, ...f });
    }
  }

  for (const e of cfg.exemptions) {
    if (e.expires && e.expires < today) {
      findings.push({
        file: e.path,
        id: e.rule,
        line: 1,
        msg: `its exemption expired on ${e.expires}.`,
        fix: `Fix the file and delete the entry from ${LEDGER}.`,
      });
    } else if (!e.used && !opts.changed && !opts.paths?.length) {
      findings.push({
        file: e.path,
        id: e.rule,
        line: 1,
        msg: 'carries an exemption it no longer needs.',
        fix: `Delete the entry from ${LEDGER}.`,
      });
    }
  }
  return { findings, notices, stats, files: files.length, base };
}

/** Why `after` is more than a comment edit of `before`: changed code, or a removed directive. */
export function compareFile(file, before, after) {
  if (!languageOf(file))
    return before === after ? [] : ['not a source file this check reads, and it changed'];
  if (codeSignature(file, before) !== codeSignature(file, after))
    return ['code changed, not only comments'];
  const directives = (src) =>
    (readComments(file, src)?.comments ?? []).filter((c) => isDirective(c.text)).map((c) => c.text);
  const kept = directives(after);
  const out = [];
  for (const d of directives(before)) {
    const i = kept.indexOf(d);
    if (i < 0) out.push(`a directive was removed: ${d}`);
    else kept.splice(i, 1);
  }
  return out;
}

/**
 * Files whose code, not only their comments, changed since `ref`'s merge base; and removed
 * directives.
 */
export function sameCode(ref, { paths = [] } = {}) {
  const out = [];
  const base = mergeBase(ref);
  const status = git(['diff', '--name-status', '--no-renames', base])
    .split('\n')
    .filter(Boolean)
    .map((l) => l.split('\t'));
  for (const f of git(['ls-files', '--others', '--exclude-standard']).split('\n').filter(Boolean)) {
    status.push(['A', f]);
  }
  for (const [st, file] of status) {
    if (paths.length && !inAreas(file, paths)) continue;
    if (file.endsWith('.md')) continue;
    if (st !== 'M') {
      out.push({ file, msg: st === 'A' ? 'a new file' : 'a deleted file' });
      continue;
    }
    const before = git(['show', `${base}:${file}`]);
    const after = fs.readFileSync(path.join(REPO, file), 'utf8');
    for (const msg of compareFile(file, before, after)) out.push({ file, msg });
  }
  return out;
}

// ── output ───────────────────────────────────────────────────────────────────

function report({ stats, findings, notices }) {
  const ws = workspaceRoots();
  const areas = new Map();
  for (const s of stats) {
    const a = areas.get(areaOf(s.file, ws)) ?? { files: 0, code: 0, comment: 0, over: 0, k: {} };
    a.files++;
    a.code += s.code;
    a.comment += s.comment;
    if (s.comment > s.allowed) a.over++;
    areas.set(areaOf(s.file, ws), a);
  }
  for (const f of [...findings, ...notices]) {
    const a = areas.get(areaOf(f.file, ws));
    if (a) a.k[f.id] = (a.k[f.id] ?? 0) + 1;
  }
  const rows = [...areas].sort((x, y) => y[1].comment - x[1].comment);
  console.log(
    `\n${'area'.padEnd(34)} files  comment/code   pct  overK2 ${ALL.filter((k) => k !== 'K2').join('   ')}`
  );
  for (const [name, a] of rows) {
    const pct = a.code ? ((a.comment / a.code) * 100).toFixed(1) : '0.0';
    const ks = ALL.filter((k) => k !== 'K2')
      .map((k) => String(a.k[k] ?? 0).padStart(4))
      .join(' ');
    console.log(
      `${name.padEnd(34)} ${String(a.files).padStart(5)} ${String(a.comment).padStart(7)}/${String(a.code).padEnd(7)} ${pct.padStart(5)} ${String(a.over).padStart(6)} ${ks}`
    );
  }
  const tot = stats.reduce((t, s) => ({ c: t.c + s.comment, n: t.n + s.code }), { c: 0, n: 0 });
  console.log(`\n${stats.length} files, ${tot.c} comment lines against ${tot.n} lines of code.`);
}

function parseArgs(argv) {
  const opts = { paths: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') continue;
    else if (a === '--json') opts.json = true;
    else if (a === '--report') opts.report = true;
    else if (a === '--strict') opts.strict = true;
    else if (a === '--changed') {
      opts.changed = true;
      if (argv[i + 1] && !argv[i + 1].startsWith('--')) opts.base = argv[++i];
    } else if (a === '--base') opts.base = argv[++i];
    else if (a === '--same-code') opts.sameCode = argv[++i];
    else if (a.startsWith('--')) {
      console.error(`Unknown argument: ${a}`);
      process.exit(2);
    } else opts.paths.push(a.replace(/\/$/, ''));
  }
  return opts;
}

function printFindings(findings) {
  const byFile = new Map();
  for (const f of findings) byFile.set(f.file, [...(byFile.get(f.file) ?? []), f]);
  for (const [file, group] of [...byFile].sort()) {
    console.log(`── ${file} ${'─'.repeat(Math.max(4, 68 - file.length))}\n`);
    for (const f of group.sort((a, b) => a.line - b.line)) {
      console.log(`  ✗ [${f.id}] :${f.line} — ${f.msg}`);
      for (const line of f.fix.match(/.{1,86}(\s|$)/g) ?? [f.fix])
        console.log(`        ${line.trim()}`);
    }
    console.log('');
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.sameCode) {
    const out = sameCode(opts.sameCode, opts);
    if (opts.json) console.log(JSON.stringify(out, null, 2));
    else if (!out.length)
      console.log(`✓ comments:check --same-code ${opts.sameCode} — only comments changed`);
    else {
      console.log(
        `✗ comments:check --same-code ${opts.sameCode} — ${out.length} file(s) changed more than comments\n`
      );
      for (const o of out) console.log(`  ✗ ${o.file} — ${o.msg}`);
    }
    process.exitCode = out.length ? 1 : 0;
    return;
  }
  const result = run(opts);
  const { findings, notices } = result;
  if (opts.report) report(result);
  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = findings.length ? 1 : 0;
    return;
  }
  const scope = opts.changed ? `changed since ${result.base}` : 'tracked';
  const counts = ALL.map((k) => [k, notices.filter((n) => n.id === k).length]).filter(([, n]) => n);
  const noticeLine = counts.length
    ? `  ${notices.length} notice(s) outside the armed areas (${counts.map(([k, n]) => `${k} ${n}`).join(', ')}); \`--strict <path>\` lists them.`
    : '';
  if (!findings.length) {
    console.log(`✓ pnpm run comments:check — ${result.files} ${scope} files, nothing to fix`);
    if (noticeLine) console.log(noticeLine);
    return;
  }
  console.log(`✗ pnpm run comments:check — ${findings.length} problem(s), ${scope} files\n`);
  printFindings(findings);
  if (noticeLine) console.log(noticeLine);
  console.log(`What a comment may say: ${GUIDE}`);
  process.exitCode = 1;
}

if (process.argv[1]?.endsWith('check-code-comments.mjs')) main();
