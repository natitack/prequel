#!/usr/bin/env node
// What an agent session costs in context. The dollar column converts transcript tokens at list
// prices: it is not a bill, so compare sessions with each other, never with an invoice.
// Counts are per API request, not per transcript record: one response is several records.
// Reads only the sizes and names of tool calls, never their values, and writes nothing.

// Not an oracle, so not `*:check`: it reads local state outside the work tree.
// ─────────────────────────────────────────────────────────────────────────────
import { readdirSync, statSync, createReadStream } from 'node:fs';
import { join, basename } from 'node:path';
import { homedir } from 'node:os';
import { createInterface } from 'node:readline';

/**
 * Per-Mtok rates: `input, cacheWrite5m, cacheRead, output[, cacheWrite1h]`, the published list
 * prices for Opus-class models. `--rates 0,0,0,0` gives a token-only report.
 * The fifth entry defaults to `input x 2`, the one-hour cache-write tier.
 */
const DEFAULT_RATES = [15, 18.75, 1.5, 75];

// `LONG_MULT` stays 1: no sourced long-context price sheet exists in this repository.
const LONG_CONTEXT_TOKENS = 200_000;

const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const val = (f, d = null) => {
  const i = argv.indexOf(f);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};

const bad = (msg) => {
  // An argument error exits non-zero, unlike a missing root: a report that prints a single
  // number must not print `$NaN` without complaint.
  console.error(`session:report — ${msg}`);
  process.exit(2);
};

function numArg(flag, dflt, { min = 0, integer = false } = {}) {
  const raw = val(flag, null);
  if (raw === null) return dflt;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || (integer && !Number.isInteger(n))) {
    bad(`${flag} expects ${integer ? 'an integer' : 'a number'} of at least ${min} — got "${raw}"`);
  }
  return n;
}

/** One rate card: 4 or 5 non-negative numbers. */
function card(raw, where) {
  const parts = raw.split(',').map((x) => Number(x.trim()));
  if (
    (parts.length !== 4 && parts.length !== 5) ||
    parts.some((n) => !Number.isFinite(n) || n < 0)
  ) {
    bad(
      `${where} expects 4 or 5 non-negative numbers "in,cacheWrite5m,cacheRead,out[,cacheWrite1h]" — got "${raw}"`
    );
  }
  return parts;
}

const ROOT = val('--root', join(homedir(), '.claude', 'projects'));
const DAYS = numArg('--days', 0);
const ONLY = val('--session', null);
const PROJECT = val('--project', null);
const LIMIT = numArg('--limit', 20, { min: 1, integer: true });
const AS_JSON = has('--json');
const LONG_MULT = 1;

/**
 * Bounds for callers with a timeout: `--stale-secs`, `--max-bytes` and `--exclude` choose reads.
 * What they exclude is always reported, never dropped.
 */
const STALE_SECS = numArg('--stale-secs', 0);
const MAX_BYTES = numArg('--max-bytes', 0);
const EXCLUDE = val('--exclude', null);
const RATES = val('--rates', null) ? card(val('--rates'), '--rates') : DEFAULT_RATES;

// `MODEL_RATES` is deliberately empty: every model converts at the Opus card (`DEFAULT_RATES`).
// `--model-rates` overrides the empty table.
const MODEL_RATES = [];
{
  const raw = val('--model-rates', null);
  if (raw !== null) {
    for (const clause of raw.split(';')) {
      if (clause.trim() === '') continue;
      const eq = clause.indexOf('=');
      if (eq < 1) bad(`--model-rates expects "substring=in,cw,cr,out" — got "${clause}"`);
      MODEL_RATES.push([clause.slice(0, eq).trim(), card(clause.slice(eq + 1), '--model-rates')]);
    }
  }
}

/** The window, as an epoch ms floor. 0 means "everything". */
const WINDOW_START = DAYS > 0 ? Date.now() - DAYS * 86_400_000 : 0;

const ratesFor = (model) => {
  if (typeof model === 'string') {
    for (const [needle, c] of MODEL_RATES) if (model.includes(needle)) return c;
  }
  return RATES;
};

/**
 * One call's conversion, at its own model's card. The one-hour cache-write part comes from the
 * breakdown, and the rest of the flat cache-write total is five-minute.
 */
function callUsd(u, model, ctx) {
  const c = ratesFor(model);
  const inp = u.input_tokens || 0;
  const cw = u.cache_creation_input_tokens || 0;
  const cr = u.cache_read_input_tokens || 0;
  const brk = u.cache_creation;
  const cw1h = brk && typeof brk === 'object' ? brk.ephemeral_1h_input_tokens || 0 : 0;
  const cw5m = Math.max(0, cw - cw1h);
  const rate1h = c[4] ?? c[0] * 2;
  const mult = ctx > LONG_CONTEXT_TOKENS ? LONG_MULT : 1;
  return (
    (inp * c[0] * mult + cw5m * c[1] * mult + cw1h * rate1h * mult + cr * c[2] * mult) / 1e6 +
    ((u.output_tokens || 0) * c[3]) / 1e6
  );
}

/** Every `*.jsonl` under `dir`, recursively. Bounded, because this is $HOME. */
function jsonlUnder(dir, out, depth = 0) {
  if (depth > 4) return;
  let ents;
  try {
    ents = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of ents) {
    const p = join(dir, e.name);
    if (e.isDirectory()) jsonlUnder(p, out, depth + 1);
    else if (e.name.endsWith('.jsonl')) out.push(p);
  }
}

/**
 * Every session under `root`, newest first; `null` without a root. A session is a group of
 * files: `<project>/<id>.jsonl` and its `subagents/` transcripts, both of its cost.
 */
function transcripts(root) {
  let projects;
  try {
    projects = readdirSync(root, { withFileTypes: true });
  } catch {
    return null;
  }
  const byId = new Map();
  const add = (session, project, path, isSub) => {
    let st;
    try {
      // `size` comes free with `mtime`'s stat, and `--max-bytes` refuses a file unopened.
      st = statSync(path);
    } catch {
      // A file gone between readdir and stat is a rotated live session, not an error.
      return;
    }
    let e = byId.get(session);
    if (e === undefined) {
      e = { session, project, paths: [], mtime: 0, bytes: 0 };
      byId.set(session, e);
    }
    e.paths.push({ path, isSub });
    e.bytes += st.size;
    if (st.mtimeMs > e.mtime) e.mtime = st.mtimeMs;
  };

  for (const p of projects) {
    if (!p.isDirectory()) continue;
    if (PROJECT !== null && p.name !== PROJECT) continue;
    const dir = join(root, p.name);
    let ents;
    try {
      ents = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of ents) {
      if (e.isDirectory()) {
        const subs = [];
        jsonlUnder(join(dir, e.name, 'subagents'), subs);
        for (const s of subs) add(e.name, p.name, s, true);
      } else if (e.name.endsWith('.jsonl')) {
        add(basename(e.name, '.jsonl'), p.name, join(dir, e.name), false);
      }
    }
  }
  // The parent conversation comes first, so a request shared with a subagent counts there.
  const out = [...byId.values()];
  for (const e of out) e.paths.sort((a, b) => Number(a.isSub) - Number(b.isSub));
  return out.sort((a, b) => b.mtime - a.mtime);
}

/** The percentile of an already-sorted array, or 0 for an empty one. */
function pct(sorted, p) {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

/** The byte size of a structured tool_result, retaining none of it. */
function sizeOf(parts) {
  let n = 0;
  for (const p of parts) if (p && typeof p.text === 'string') n += p.text.length;
  return n;
}

/**
 * One transcript's usage, batching and shape. Streamed: a transcript can exceed 1 GB, and
 * `readFileSync` on one stalls on the 9p mount.
 */
async function readSession(entry) {
  const s = {
    session: entry.session,
    project: entry.project,
    mtime: entry.mtime,
    bytes: entry.bytes,
    records: 0,
    calls: 0,
    input: 0,
    cacheWrite: 0,
    cacheRead: 0,
    output: 0,
    usd: 0,
    contexts: [],
    assistantTurns: 0,
    toolTurns: 0,
    toolCalls: 0,
    batchedTurns: 0,
    sidechainCalls: 0,
    tools: new Map(),
    resultBytes: 0,
    models: new Set(),
    first: null,
    last: null,
  };

  // Two keys, since the counter families identify differently; a record with neither counts once.
  const seenRequests = new Set();
  const seenRecords = new Set();
  /** Request key → `tool_use` blocks in that response. Turns are derived from this. */
  const perRequest = new Map();
  let anonymous = 0;

  for (const file of entry.paths) {
    const rl = createInterface({
      input: createReadStream(file.path, { encoding: 'utf8' }),
      crlfDelay: Infinity,
    });
    for await (const line of rl) {
      if (line.length < 2) continue;
      let d;
      try {
        d = JSON.parse(line);
      } catch {
        continue;
      }
      const ts = typeof d.timestamp === 'string' ? d.timestamp : null;
      // The window is applied per record. A record without a timestamp counts: over-reporting
      // is the safe error for a cost report.
      if (WINDOW_START > 0 && ts !== null && Date.parse(ts) < WINDOW_START) continue;

      const m = d.message;
      if (!m || typeof m !== 'object') continue;

      const rid = typeof d.requestId === 'string' ? d.requestId : null;
      const uid = typeof d.uuid === 'string' ? d.uuid : null;

      const u = m.usage;
      if (u && typeof u === 'object') {
        s.records += 1;
        // Every record of one request repeats its usage, so only the first is counted.
        const key = rid ?? uid;
        if (key === null || !seenRequests.has(key)) {
          if (key !== null) seenRequests.add(key);
          const inp = u.input_tokens || 0;
          const cw = u.cache_creation_input_tokens || 0;
          const cr = u.cache_read_input_tokens || 0;
          const ctx = inp + cw + cr;
          s.calls += 1;
          s.input += inp;
          s.cacheWrite += cw;
          s.cacheRead += cr;
          s.output += u.output_tokens || 0;
          s.contexts.push(ctx);
          s.usd += callUsd(u, m.model, ctx);
          // `last` is an API call's date, not a bookkeeping record written after the session.
          if (ts) {
            if (!s.first || ts < s.first) s.first = ts;
            if (!s.last || ts > s.last) s.last = ts;
          }
          if (d.isSidechain || file.isSub) s.sidechainCalls += 1;
          if (typeof m.model === 'string') s.models.add(m.model);
        }
      }

      // Names and sizes only: a tool_use's input and a tool_result's content are never read.
      const content = m.content;
      if (!Array.isArray(content)) continue;
      if (uid !== null && seenRecords.has(uid)) continue;
      if (uid !== null) seenRecords.add(uid);

      if (d.type === 'assistant') {
        let n = 0;
        for (const b of content) {
          if (!b || b.type !== 'tool_use') continue;
          n += 1;
          const name = typeof b.name === 'string' ? b.name : '?';
          s.tools.set(name, (s.tools.get(name) || 0) + 1);
        }
        // Bucketed per request: one response arrives as several records, so count requests.
        const key = rid ?? (uid === null ? `#${(anonymous += 1)}` : `u:${uid}`);
        perRequest.set(key, (perRequest.get(key) || 0) + n);
      } else {
        for (const b of content) {
          if (!b || b.type !== 'tool_result') continue;
          const c = b.content;
          s.resultBytes += typeof c === 'string' ? c.length : Array.isArray(c) ? sizeOf(c) : 0;
        }
      }
    }
  }
  // A turn is a request, derived after every file: a response's records need not be adjacent.
  for (const n of perRequest.values()) {
    s.assistantTurns += 1;
    if (n === 0) continue;
    s.toolTurns += 1;
    s.toolCalls += n;
    if (n > 1) s.batchedTurns += 1;
  }
  s.contexts.sort((a, b) => a - b);
  return s;
}

const big = (n) =>
  n >= 1e9
    ? `${(n / 1e9).toFixed(2)}B`
    : n >= 1e6
      ? `${(n / 1e6).toFixed(1)}M`
      : n >= 1e3
        ? `${Math.round(n / 1e3)}k`
        : `${n}`;

const money = (n) =>
  n >= 100
    ? n.toLocaleString('en-US', { maximumFractionDigits: 0 })
    : n >= 1
      ? n.toFixed(2)
      : n.toFixed(4);

const found = transcripts(ROOT);
if (found === null) {
  // No agent transcripts is not a failure: a non-zero exit would read as a broken check.
  console.log(`session:report — no transcript directory at ${ROOT}`);
  console.log('Pass --root <dir> if this harness stores sessions elsewhere.');
  process.exit(0);
}

const freshAfter = Date.now() - STALE_SECS * 1000;

// `--session` asks for a subset, so what it leaves out is not a skip. The bounds refuse a
// transcript the caller asked for, so each refusal is recorded and printed.
const skipped = [];
const selected = [];
for (const e of found) {
  // mtime is only a pre-filter: it is never earlier than the last record, so it can over-include.
  // A transcript above the cutoff may hold no call in the window; the per-record clip decides.
  if (WINDOW_START > 0 && e.mtime < WINDOW_START) continue;
  if (ONLY && !e.session.startsWith(ONLY)) continue;

  const why =
    EXCLUDE && e.session.startsWith(EXCLUDE)
      ? 'excluded'
      : STALE_SECS > 0 && e.mtime > freshAfter
        ? 'live'
        : MAX_BYTES > 0 && e.bytes > MAX_BYTES
          ? 'too-large'
          : selected.length >= LIMIT
            ? 'over-limit'
            : null;
  if (why !== null) {
    skipped.push({ session: e.session, project: e.project, bytes: e.bytes, why });
    continue;
  }
  selected.push(e);
}

const read = [];
for (const e of selected) read.push(await readSession(e));
const sessions = WINDOW_START > 0 ? read.filter((s) => s.calls > 0) : read;
sessions.sort((a, b) => b.usd - a.usd);

const totals = sessions.reduce(
  (t, s) => {
    t.calls += s.calls;
    t.records += s.records;
    t.input += s.input;
    t.cacheWrite += s.cacheWrite;
    t.cacheRead += s.cacheRead;
    t.output += s.output;
    t.toolCalls += s.toolCalls;
    t.toolTurns += s.toolTurns;
    t.assistantTurns += s.assistantTurns;
    t.resultBytes += s.resultBytes;
    return t;
  },
  {
    calls: 0,
    records: 0,
    input: 0,
    cacheWrite: 0,
    cacheRead: 0,
    output: 0,
    toolCalls: 0,
    toolTurns: 0,
    assistantTurns: 0,
    resultBytes: 0,
  }
);

const grandUsd = sessions.reduce((n, s) => n + s.usd, 0);
const batchAll = totals.toolTurns ? totals.toolCalls / totals.toolTurns : 0;
const noToolAll = totals.assistantTurns
  ? (100 * (totals.assistantTurns - totals.toolTurns)) / totals.assistantTurns
  : 0;

if (AS_JSON) {
  console.log(
    JSON.stringify(
      {
        root: ROOT,
        rates: RATES,
        window: DAYS > 0 ? { days: DAYS, since: new Date(WINDOW_START).toISOString() } : null,
        sessions: sessions.map((s) => ({
          session: s.session,
          project: s.project,
          first: s.first,
          last: s.last,
          models: [...s.models],
          calls: s.calls,
          records: s.records,
          tokens: {
            input: s.input,
            cacheWrite: s.cacheWrite,
            cacheRead: s.cacheRead,
            output: s.output,
          },
          context: {
            p50: pct(s.contexts, 0.5),
            p90: pct(s.contexts, 0.9),
            max: s.contexts.at(-1) || 0,
          },
          turns: {
            assistant: s.assistantTurns,
            withTool: s.toolTurns,
            noTool: s.assistantTurns - s.toolTurns,
            batched: s.batchedTurns,
          },
          toolCalls: s.toolCalls,
          batchFactor: s.toolTurns ? s.toolCalls / s.toolTurns : 0,
          sidechainCalls: s.sidechainCalls,
          toolResultBytes: s.resultBytes,
          topTools: [...s.tools.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6),
          estimatedUsd: s.usd,
        })),
        skipped,
        totals: { ...totals, batchFactor: batchAll, estimatedUsd: grandUsd },
      },
      null,
      2
    )
  );
  process.exit(0);
}

function printSkipped() {
  if (skipped.length === 0) return;
  const reason = {
    live: 'still being written',
    'too-large': `over --max-bytes ${MAX_BYTES.toLocaleString()}`,
    excluded: '--exclude',
    'over-limit': `over --limit ${LIMIT}`,
  };
  // Refusals are grouped and capped: 24 names on one line is a skip nobody reads.
  const groups = new Map();
  for (const k of skipped) {
    if (!groups.has(k.why)) groups.set(k.why, []);
    groups.get(k.why).push(k);
  }
  for (const [why, ks] of groups) {
    const shown = ks
      .slice(0, 4)
      .map((k) => `${k.session.slice(0, 8)} (${(k.bytes / 1e6).toFixed(1)} MB)`);
    const more = ks.length > shown.length ? ` + ${ks.length - shown.length} more` : '';
    console.log(`  skipped ${ks.length}, ${reason[why] ?? why}: ${shown.join(' · ')}${more}`);
  }
}

if (sessions.length === 0) {
  console.log(
    `session:report — no sessions under ${ROOT}${DAYS ? ` in the last ${DAYS} days` : ''}`
  );
  // Printed before the exit, since "no sessions" with refused transcripts would hide why.
  printSkipped();
  process.exit(0);
}

console.log('');
console.log(
  '  session     calls   ctx p50  ctx p90   cache-read   output   tools  batch  no-tool     est $'
);
console.log('  ' + '─'.repeat(94));
for (const s of sessions) {
  const noTool = s.assistantTurns ? (100 * (s.assistantTurns - s.toolTurns)) / s.assistantTurns : 0;
  const batch = s.toolTurns ? s.toolCalls / s.toolTurns : 0;
  console.log(
    '  ' +
      [
        s.session.slice(0, 8).padEnd(8),
        s.calls.toLocaleString().padStart(8),
        big(pct(s.contexts, 0.5)).padStart(9),
        big(pct(s.contexts, 0.9)).padStart(8),
        big(s.cacheRead).padStart(12),
        big(s.output).padStart(8),
        s.toolCalls.toLocaleString().padStart(7),
        batch.toFixed(2).padStart(6),
        `${noTool.toFixed(1)}%`.padStart(8),
        money(s.usd).padStart(9),
      ].join(' ')
  );
}
console.log('  ' + '─'.repeat(94));
console.log('');
// The ratio is the evidence that deduplication happened, and the tripwire for a format change.
const collapse = totals.calls ? totals.records / totals.calls : 0;
console.log(
  `  ${sessions.length} session(s) · ${totals.calls.toLocaleString()} API calls ` +
    `from ${totals.records.toLocaleString()} records (${collapse.toFixed(1)}x)` +
    (DAYS ? ` · calls in the last ${DAYS} days only` : '')
);
printSkipped();
console.log(
  `  ${big(totals.cacheRead)} cache-read · ${big(totals.cacheWrite)} cache-write · ${big(totals.output)} output`
);
console.log(`  ≈ $${money(grandUsd)} at ${RATES.join('/')} per Mtok — A CONVERSION, NOT A BILL`);
console.log('  A flat-rate plan bills none of it per token. Compare sessions, never a bill.');
console.log('');
console.log(`  batching       ${batchAll.toFixed(2)} tool calls per tool-bearing turn`);
console.log(`  turns w/o tool ${noToolAll.toFixed(1)}% — a full context each, running nothing`);
console.log(
  `  tool output    ${(totals.resultBytes / 1e6).toFixed(1)} MB collected, for ${big(totals.cacheRead)} tokens of context`
);

// Assumes only that independent calls batch, which the harness already asks for.
if (batchAll > 0 && batchAll < 3 && totals.calls > 100) {
  const target = 3;
  const saved = totals.toolTurns - Math.ceil(totals.toolCalls / target);
  const perCall = totals.cacheRead / Math.max(totals.calls, 1);
  console.log('');
  console.log(
    `  → at ${target} calls per turn that is ${saved.toLocaleString()} fewer turns, ≈ ${big(saved * perCall)} tokens`
  );
}
console.log('');
