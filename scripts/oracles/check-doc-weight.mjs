#!/usr/bin/env node
// check-doc-weight.mjs: doc read-cost budgets. Rules L1, L2, L4-L11: docs/oracles.md#doc-weight.
// There is no L3: code comments are check-code-comments.mjs's.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { areaOf, workspaceRoots } from '../lib/workspace-roots.mjs';
import { excludedDocFilter } from '../lib/doc-exclusions.mjs';

const ALL_CHECKS = ['L1', 'L2', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10', 'L11'];

const LEDGER = 'config/doc-oracle.json';

/** Near its ceiling a file gets a notice: one edit re-pads a table and fails the gate. */
export const NOTICE_FRACTION = 0.9;

/**
 * What a change that grows a doc must leave, overridden by `weight.headroom`: a share of a file's
 * budget, a share of an area's byte ceiling, and spare files under its file ceiling. Two PRs that
 * each fit merge one after the other, and the headroom is what the second one spends.
 */
export const DEFAULT_HEADROOM = { file: 0.05, area: 0.03, spareFiles: 1 };

/** Whole-read ceiling, about 8k tokens: a file read entirely when its workspace is touched. */
const WHOLE_READ_MAX = 32768;
/** Reference ceiling, about 16k tokens: a file opened one section at a time. */
const REFERENCE_MAX = 65536;

const ROOT_WHOLE_READ = new Set(['README.md', 'SECURITY.md']);

/** Generated markdown, owned by the generator's own oracle rather than this one. */
const GENERATED_PREFIXES = ['.claude/skills/'];

/** Phrases with which a document narrates a previous version of itself. */
const SELF_NARRATION = [
  'prose that used to live in',
  'the comment this replaces',
  'this comment used to',
  'this file used to',
  'this section used to',
  'the entry that used to sit here',
  'used to say',
  'the previous comment',
];

const CHRONOLOGY_HEADING = /^#{1,6}\s+(changelog|history|revision history)\s*$/i;

/** Advisory only (--report): the broad shape of historical narration. */
const NARRATION_MARKERS =
  /\b(used to|formerly|previously|no longer|prior to|originally|has since|was renamed|superseded|in the past|historically|the old)\b/i;

function parseArgs(argv) {
  const opts = { only: null, json: false, report: false, base: undefined };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    // pnpm forwards `--` through to the script instead of consuming it.
    if (a === '--') continue;
    if (a === '--json') opts.json = true;
    else if (a === '--report') opts.report = true;
    else if (a === '--only') opts.only = argv[++i];
    else if (a === '--base') opts.base = argv[++i];
    else if (a.startsWith('--only=')) {
      console.error(`Use a space, not '=':  --only ${a.slice('--only='.length)}`);
      process.exit(2);
    } else {
      console.error(`Unknown argument: ${a}`);
      process.exit(2);
    }
  }
  if (opts.only && !ALL_CHECKS.includes(opts.only)) {
    console.error(`Unknown check '${opts.only}'. Known: ${ALL_CHECKS.join(' ')}`);
    process.exit(2);
  }
  return opts;
}

const REPO = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const git = (args) =>
  execFileSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const readFile = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

export function defaultBase(env = process.env) {
  return env.GITHUB_BASE_REF ? `origin/${env.GITHUB_BASE_REF}` : 'origin/main';
}

/** Every markdown file's bytes at `base`'s merge base, which is what a change grew from. */
function sizesAt(base) {
  let mb;
  try {
    mb = git(['merge-base', base, 'HEAD']).trim();
  } catch {
    throw new Error(
      `no merge base between ${base} and HEAD, so what this change grew cannot be measured. ` +
        `Fetch it (git fetch origin main), or name one with --base <ref>.`
    );
  }
  const out = new Map();
  for (const rec of git(['ls-tree', '-r', '-l', '-z', '--full-tree', mb]).split('\0')) {
    const m = rec.match(/^\d+ blob [0-9a-f]+ +(\d+)\t(.+\.md)$/s);
    if (m) out.set(m[2], Number(m[1]));
  }
  return out;
}

/** Blank fenced regions so a doc may quote what it forbids. Preserves numbering. */
export function unfenced(src) {
  const out = [];
  let fence = null;
  for (const line of src.split('\n')) {
    const m = line.match(/^\s*(```+|~~~+)/);
    if (m) {
      const tick = m[1][0];
      if (fence === null) fence = tick;
      else if (fence === tick) fence = null;
      out.push('');
      continue;
    }
    out.push(fence !== null ? '' : line);
  }
  return out;
}

/** Relative link targets in a markdown source, fences ignored. */
export function linkTargets(src) {
  const out = [];
  for (const line of unfenced(src)) {
    for (const m of line.matchAll(/\]\(([^)\s]+)\)/g)) {
      const t = m[1].split('#')[0];
      if (!t || /^(https?:|mailto:)/.test(t)) continue;
      out.push(t);
    }
  }
  return out;
}

/** The budget a markdown file answers to; `always` and `generated` are not this oracle's. */
export function classify(rel, { wsRoots, alwaysLoaded }) {
  if (alwaysLoaded.has(rel)) return 'always';
  if (GENERATED_PREFIXES.some((p) => rel.startsWith(p))) return 'generated';
  if (ROOT_WHOLE_READ.has(rel)) return 'whole';
  if (/^\.agents\/skills\/[^/]+\/SKILL\.md$/.test(rel)) return 'whole';
  if (wsRoots.some((ws) => rel === `${ws}/README.md`)) return 'whole';
  return 'reference';
}

export const CEILINGS = { WHOLE_READ_MAX, REFERENCE_MAX };
/** Whether a file is close enough to its ceiling to warrant a notice; pure, for synthetic tests. */
export const nearCeiling = (bytes, cap) => bytes <= cap && bytes > cap * NOTICE_FRACTION;

/**
 * L1's verdict on one file: `under`, `over`, `exempt` within its `maxBytes`, or `ratchet`; and
 * `tight` when this change grew it from `growth.base` bytes into the last `growth.share` of `cap`.
 */
export function l1Status(bytes, cap, exemption, growth) {
  if (bytes <= cap) {
    const grew = growth && bytes > growth.base;
    return grew && cap - bytes < cap * growth.share ? 'tight' : 'under';
  }
  if (!exemption) return 'over';
  if (typeof exemption.maxBytes === 'number' && bytes > exemption.maxBytes) return 'ratchet';
  return 'exempt';
}

export const ceilingFor = (cls) => (cls === 'whole' ? WHOLE_READ_MAX : REFERENCE_MAX);

/** Which `<ws>/docs/**` files a README reaches, following links transitively. */
export function reachableDocs(ws, trackedSet, read) {
  const seen = new Set();
  const queue = [`${ws}/README.md`];
  while (queue.length) {
    const cur = queue.shift();
    if (seen.has(cur) || !trackedSet.has(cur)) continue;
    seen.add(cur);
    for (const t of linkTargets(read(cur))) {
      if (t.startsWith('/') || t.startsWith('#')) continue;
      let resolved = path.posix.normalize(path.posix.join(path.posix.dirname(cur), t));
      // A link to a directory reaches its README, as GitHub renders it.
      if (!resolved.endsWith('.md')) {
        const asIndex = path.posix.join(resolved.replace(/\/$/, ''), 'README.md');
        if (trackedSet.has(asIndex)) resolved = asIndex;
      }
      if (resolved.endsWith('.md') && !seen.has(resolved)) queue.push(resolved);
    }
  }
  return seen;
}

/** The area L7 sums a file into; splitting inside an area cannot pass L7. */
export { areaOf };

/** An area's ceiling is its size plus 5% (at least 4 KiB), on a 1 KiB boundary. */
export const areaSlack = (bytes) => Math.max(4096, Math.ceil(bytes * 0.05));
export const areaCeiling = (bytes) => Math.ceil((bytes + areaSlack(bytes)) / 1024) * 1024;

/** Whether a change that grew an area left too little under its entry, in bytes or in files. */
export function areaTight({ bytes, files }, entry, growth = {}) {
  const { base, share = DEFAULT_HEADROOM.area, spareFiles = DEFAULT_HEADROOM.spareFiles } = growth;
  return {
    bytes: !!base && bytes > base.bytes && entry.maxBytes - bytes < entry.maxBytes * share,
    files: !!base && files > base.files && entry.maxFiles - files < spareFiles,
  };
}

/**
 * L7's verdict on one area: shrinking by more than its slack, or losing more files than the spare,
 * must lower its ledger entry; `tight` when this change grew it into its headroom.
 */
export function areaStatus({ bytes, files }, entry, growth) {
  if (!entry) return 'missing';
  if (bytes > entry.maxBytes || files > entry.maxFiles) return 'over';
  const tight = areaTight({ bytes, files }, entry, growth);
  if (tight.bytes || tight.files) return 'tight';
  const spare = growth?.spareFiles ?? DEFAULT_HEADROOM.spareFiles;
  if (entry.maxFiles - files > spare || entry.maxBytes - bytes > 2 * areaSlack(bytes)) {
    return 'stale';
  }
  return 'ok';
}

/** Below this a docs/ file is a section that was given its own file. */
export const FRAGMENT_MIN = 3072;

export const isFragment = (rel, bytes) =>
  /(^|\/)docs\//.test(rel) && path.posix.basename(rel) !== 'README.md' && bytes < FRAGMENT_MIN;

export const isPlan = (rel) => /(^|\/)plans\//.test(rel);

/** Duplicate passages: files sharing 23 or more consecutive prose words, by shingles. */
export const SHINGLE_WORDS = 12;
export const DUPLICATE_MIN_SHARED = 12;

/** The shingles of a markdown source, each with the line it starts on. */
export function shingles(src, n = SHINGLE_WORDS) {
  const out = new Map();
  let run = [];
  const close = () => {
    for (let i = 0; i + n <= run.length; i++) {
      const key = run
        .slice(i, i + n)
        .map((w) => w.word)
        .join(' ');
      if (!out.has(key)) out.set(key, run[i].line);
    }
    run = [];
  };
  unfenced(src).forEach((line, i) => {
    if (!line.trim() || /^\s*(#|\||<!--)/.test(line)) return close();
    const text = line
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[`*_>]/g, '')
      .toLowerCase();
    for (const word of text.match(/[a-z0-9][a-z0-9'’-]*/g) ?? []) run.push({ word, line: i + 1 });
  });
  close();
  return out;
}

/** A line carrying a date or a CI run id: the unit a measurement log is made of. */
const MEASUREMENT_LINE = /\b20\d\d-[01]\d-[0-3]\d\b|\brun\s+#?\d{9,}\b|\/actions\/runs\/\d+/i;

export const measurementLines = (src) =>
  unfenced(src).filter((l) => MEASUREMENT_LINE.test(l)).length;

export function run(opts = {}) {
  const wanted = (id) => !opts.only || opts.only === id;

  const tracked = git(['ls-files']).split('\n').filter(Boolean);
  const trackedSet = new Set(tracked);

  // `opts.ledger` is for tests, which need a ledger that disagrees with the tree.
  const ledger = opts.ledger ?? JSON.parse(readFile(LEDGER));
  // `excludedTrees` is markdown that is not documentation: its weight is its author's.
  const isExcluded = excludedDocFilter(ledger);
  const docs = tracked.filter((f) => f.endsWith('.md') && !isExcluded(f));
  const alwaysLoaded = new Set((ledger.alwaysLoaded ?? []).map((e) => e.file));
  const weight = ledger.weight ?? {};
  const exemptions = (weight.exemptions ?? []).map((e) => ({ ...e, used: 0 }));
  const measurementMax = weight.measurementMaxLines ?? 10;
  const areaLedger = weight.areas ?? {};
  const headroom = { ...DEFAULT_HEADROOM, ...weight.headroom };
  // What a change grew is measured from the merge base; `opts.baseSizes` is for tests.
  const needsBase = wanted('L1') || wanted('L7');
  const baseSizes = opts.baseSizes ?? (needsBase ? sizesAt(opts.base ?? defaultBase()) : new Map());
  // A rule not in `armed` runs, and its findings are notices with no exit code.
  const armed = new Set(weight.armed ?? ALL_CHECKS);

  const findings = [];
  const notices = [];
  const add = (id, file, line, msg, fix) =>
    (armed.has(id) ? findings : notices).push({ id, file, line, msg, fix });

  const wsRoots = workspaceRoots();
  // Refuse rather than pass: a narrower answer nobody notices is a broken check.
  if (!wsRoots.length) throw new Error('workspaceRoots() returned nothing — refusing to run.');

  const cache = new Map();
  const read = (rel) => {
    if (!cache.has(rel)) cache.set(rel, readFile(rel));
    return cache.get(rel);
  };
  const exFor = (p, rule) => exemptions.find((e) => e.path === p && e.rule === rule);
  const consume = (p, rule) => {
    const e = exFor(p, rule);
    if (!e) return false;
    e.used++;
    return true;
  };

  const today = new Date().toISOString().slice(0, 10);

  const sizes = new Map();
  for (const f of docs) {
    const cls = classify(f, { wsRoots, alwaysLoaded });
    if (cls === 'always' || cls === 'generated') continue;
    const bytes = Buffer.byteLength(read(f));
    const cap = ceilingFor(cls);
    sizes.set(f, { bytes, cap, cls });
    if (!wanted('L1')) continue;
    const ex = exFor(f, 'L1');
    const growth = { base: baseSizes.get(f) ?? 0, share: headroom.file };
    const limit = Math.floor(cap * (1 - headroom.file));
    const status = l1Status(bytes, cap, ex, growth);
    // A file this change grew into its headroom gets the finding instead of the notice.
    if (status !== 'tight' && nearCeiling(bytes, cap)) {
      const pad = bytes - Buffer.byteLength(read(f).replace(/ {2,}/g, ' '));
      notices.push({
        kind: 'near',
        id: 'L1',
        file: f,
        line: 1,
        msg:
          `${bytes} bytes — ${Math.round((bytes / cap) * 100)}% of its ${cap}-byte ` +
          `${cls}-read budget, ${cap - bytes} to spare.`,
        fix:
          `${Math.round((pad / bytes) * 100)}% of this file is table-alignment padding, and prettier ` +
          `re-pads a whole column when one cell grows — so an edit that looks unrelated can cross ` +
          `the ceiling. A change that grows it must bring it to ${limit} bytes or fewer, so trim ` +
          `it now.`,
      });
    }
    if (status === 'under') continue;
    if (status === 'tight') {
      add(
        'L1',
        f,
        1,
        `${bytes} bytes: this change grew it from ${growth.base} to ` +
          `${Math.round((bytes / cap) * 100)}% of its ${cap}-byte ${cls}-read budget, ` +
          `${cap - bytes} to spare.`,
        `A change that grows a doc must leave ${Math.round(headroom.file * 100)}% of its budget, ` +
          `so trim it to ${limit} bytes or fewer. Two PRs that each fit merge one after the other, ` +
          `and the headroom is what the second one spends. Cut chronology and dated figures first, ` +
          `then anything another file already says.`
      );
      continue;
    }
    if (ex) {
      ex.used++;
      // A file's personal ratchet: it may never grow past its seeded size.
      if (status === 'ratchet') {
        add(
          'L1',
          f,
          1,
          `${bytes} bytes — past its own exemption's ${ex.maxBytes}-byte ratchet by ${bytes - ex.maxBytes}.`,
          `An exemption is a ceiling, not a licence. Shrink the file, or state in ${LEDGER} why it had to grow.`
        );
      }
      continue;
    }
    const worst = [...read(f).matchAll(/^## .*$/gm)]
      .map((m, i, all) => ({
        heading: m[0].slice(3),
        size: (all[i + 1]?.index ?? read(f).length) - m.index,
      }))
      .sort((a, b) => b.size - a.size)
      .slice(0, 3)
      .map((x) => `${x.heading} (${(x.size / 1024).toFixed(1)} KB)`)
      .join(', ');
    add(
      'L1',
      f,
      1,
      `${bytes} bytes, over the ${cls}-read budget of ${cap} by ${bytes - cap}.`,
      cls === 'whole'
        ? `This file is read WHOLE — a workspace README on entry, or a SKILL.md a harness inlines ` +
            `on invocation. Largest sections: ${worst}. Cut before you move: chronology and dated ` +
            `figures first, then anything another file already says (link it instead). Only a whole ` +
            `topic a reader can skip belongs in ${path.posix.dirname(f)}/docs/ — and L7 still prices it.`
        : `~${Math.round(bytes / 4000)}k tokens for one read. Largest sections: ${worst}. Cut the ` +
            `chronology first — what the thing used to do belongs in git log, not here.`
    );
  }

  if (wanted('L2')) {
    for (const ws of wsRoots) {
      const owned = tracked.filter((f) => f.startsWith(`${ws}/docs/`) && f.endsWith('.md'));
      if (!owned.length || !trackedSet.has(`${ws}/README.md`)) continue;
      const reached = reachableDocs(ws, trackedSet, read);
      for (const f of owned) {
        if (reached.has(f)) continue;
        add(
          'L2',
          f,
          1,
          `not reachable by link from ${ws}/README.md.`,
          `An unlinked second guidance file is the copy that rots. Link it from the README, or from ` +
            `a docs/README.md the README links — reachability is transitive.`
        );
      }
    }
  }

  if (wanted('L4')) {
    for (const f of docs) {
      if (GENERATED_PREFIXES.some((p) => f.startsWith(p))) continue;
      const lines = unfenced(read(f));
      for (let i = 0; i < lines.length; i++) {
        const low = lines[i].toLowerCase();
        if (!SELF_NARRATION.some((p) => low.includes(p))) continue;
        if (consume(f, 'L4')) continue;
        add(
          'L4',
          f,
          i + 1,
          `this doc narrates a previous version of itself.`,
          `Say what is true now. The story is in git log and the PR that changed it.`
        );
      }
    }
  }

  if (wanted('L5')) {
    for (const f of docs) {
      if (GENERATED_PREFIXES.some((p) => f.startsWith(p))) continue;
      const lines = unfenced(read(f));
      for (let i = 0; i < lines.length; i++) {
        if (!CHRONOLOGY_HEADING.test(lines[i])) continue;
        if (consume(f, 'L5')) continue;
        add(
          'L5',
          f,
          i + 1,
          `a \`${lines[i].trim()}\` heading — a guidance file is not a changelog.`,
          `git log is the changelog, and it cannot go stale. Delete the section; anything in it that ` +
            `still binds a change is a rule, and belongs stated in the present tense above.`
        );
      }
    }
  }

  if (wanted('L6')) {
    const wsNames = new Set(wsRoots.map((w) => path.posix.basename(w)));
    const subdirs = new Set(
      tracked
        .filter((f) => f.startsWith('docs/') && f.split('/').length > 2)
        .map((f) => f.split('/')[1])
    );
    for (const d of subdirs) {
      if (!wsNames.has(d)) continue;
      const ws = wsRoots.find((w) => path.posix.basename(w) === d);
      if (consume(`docs/${d}`, 'L6')) continue;
      add(
        'L6',
        `docs/${d}/`,
        1,
        `a workspace's own docs are under root /docs.`,
        `Root /docs is for material that spans workspaces. Move these to ${ws}/docs/ and link them ` +
          `from ${ws}/README.md.`
      );
    }
  }

  // Every L1-priced file, summed by area; computed on every run, since --report prints it.
  const sumByArea = (entries) => {
    const out = new Map();
    for (const [f, bytes] of entries) {
      const a = areaOf(f, wsRoots);
      const cur = out.get(a) ?? { bytes: 0, files: 0 };
      out.set(a, { bytes: cur.bytes + bytes, files: cur.files + 1 });
    }
    return out;
  };
  const areas = sumByArea([...sizes].map(([f, { bytes }]) => [f, bytes]));
  // The base is priced by the same rules, so a file this run skips is skipped there too.
  const priced = (f) => {
    if (!f.endsWith('.md') || isExcluded(f)) return false;
    const cls = classify(f, { wsRoots, alwaysLoaded });
    return cls !== 'always' && cls !== 'generated';
  };
  const baseAreas = sumByArea([...baseSizes].filter(([f]) => priced(f)));
  if (wanted('L7')) {
    for (const [a, stat] of [...areas].sort()) {
      const entry = areaLedger[a];
      const growth = {
        base: baseAreas.get(a) ?? { bytes: 0, files: 0 },
        share: headroom.area,
        spareFiles: headroom.spareFiles,
      };
      const status = areaStatus(stat, entry, growth);
      if (status === 'ok') continue;
      // A shrink never raises a ceiling: an area that only lost a file keeps its byte cap.
      const maxBytes = Math.min(entry?.maxBytes ?? Infinity, areaCeiling(stat.bytes));
      // A new area grew from nothing, so its seed leaves the spare file a growing change must.
      let seedBytes = status === 'stale' ? maxBytes : areaCeiling(stat.bytes);
      let seedFiles = status === 'missing' ? stat.files + headroom.spareFiles : stat.files;
      if (status === 'tight') {
        const tight = areaTight(stat, entry, growth);
        seedBytes = tight.bytes ? areaCeiling(stat.bytes) : entry.maxBytes;
        seedFiles = tight.files ? stat.files + headroom.spareFiles : entry.maxFiles;
      }
      const seed = `"${a}": { "maxBytes": ${seedBytes}, "maxFiles": ${seedFiles} }`;
      const label = a === '.' ? 'the repository root' : `${a}/`;
      if (status === 'tight') {
        add(
          'L7',
          label,
          1,
          `${stat.files} docs / ${stat.bytes} bytes: this change grew it from ` +
            `${growth.base.files} / ${growth.base.bytes}, leaving ${entry.maxFiles - stat.files} ` +
            `file(s) and ${entry.maxBytes - stat.bytes} bytes under its ceiling of ` +
            `${entry.maxFiles} / ${entry.maxBytes}.`,
          `A change that grows an area must leave ${Math.round(headroom.area * 100)}% of its byte ` +
            `ceiling and ${headroom.spareFiles} spare file(s), because two PRs that each fit merge ` +
            `one after the other and the second spends the headroom. Trim the area, or set ${seed} ` +
            `in ${LEDGER} in a commit that says why it has to grow.`
        );
      } else if (status === 'missing') {
        add(
          'L7',
          label,
          1,
          `${stat.files} docs, ${stat.bytes} bytes, and no area ceiling.`,
          `Add ${seed} to weight.areas in ${LEDGER}.`
        );
      } else if (status === 'over') {
        add(
          'L7',
          label,
          1,
          `${stat.files} docs / ${stat.bytes} bytes, over its ceiling of ` +
            `${entry.maxFiles} / ${entry.maxBytes}.`,
          `Splitting moves bytes between files of one area, so it cannot pass this. Cut chronology ` +
            `and dated figures (a series belongs in observability-worker), replace a fact another ` +
            `file states with a link, fold a fragment into the doc that links it. Raising the ` +
            `ceiling is a reviewed decision: say why in the commit that does it.`
        );
      } else {
        add(
          'L7',
          label,
          1,
          `${stat.files} docs / ${stat.bytes} bytes, well under its ceiling of ` +
            `${entry.maxFiles} / ${entry.maxBytes}.`,
          `Lock the gain in: set ${seed} in ${LEDGER}, so the room cannot be spent again unseen.`
        );
      }
    }
    for (const a of Object.keys(areaLedger)) {
      if (areas.has(a)) continue;
      add('L7', LEDGER, 1, `area \`${a}\` has a ceiling and no docs.`, `Delete the entry.`);
    }
  }

  if (wanted('L8')) {
    for (const [f, { bytes }] of sizes) {
      if (!isFragment(f, bytes) || consume(f, 'L8')) continue;
      add(
        'L8',
        f,
        1,
        `${bytes} bytes — under the ${FRAGMENT_MIN}-byte floor for a document.`,
        `A section, not a document: fold it into the doc that links it, and delete this file.`
      );
    }
  }

  if (wanted('L9')) {
    for (const f of sizes.keys()) {
      if (!isPlan(f) || consume(f, 'L9')) continue;
      add(
        'L9',
        f,
        1,
        `a plan, kept in the tree.`,
        `A plan lives in its issue. Fold the reasons that outlive the work into the doc of the ` +
          `workspace that owns it, post what is still open on the issue, and delete this file.`
      );
    }
  }

  if (wanted('L10')) {
    const first = new Map();
    const pairs = new Map();
    for (const f of [...sizes.keys()].sort()) {
      for (const [key, line] of shingles(read(f))) {
        const owner = first.get(key);
        if (!owner) {
          first.set(key, { file: f, line });
          continue;
        }
        const k = `${f}\0${owner.file}`;
        const p = pairs.get(k) ?? { file: f, line, other: owner, n: 0 };
        p.n++;
        pairs.set(k, p);
      }
    }
    for (const p of pairs.values()) {
      if (p.n < DUPLICATE_MIN_SHARED || consume(p.file, 'L10')) continue;
      add(
        'L10',
        p.file,
        p.line,
        `shares ${p.n} ${SHINGLE_WORDS}-word runs of prose with ${p.other.file} (from :${p.other.line}).`,
        `State a fact once, in the file that owns it, and link it from the other. Two copies ` +
          `drift, and the reader cannot tell which one is current.`
      );
    }
  }

  if (wanted('L11')) {
    for (const f of sizes.keys()) {
      const n = measurementLines(read(f));
      if (n <= measurementMax || consume(f, 'L11')) continue;
      add(
        'L11',
        f,
        1,
        `${n} lines carry a date or a run id, over the ${measurementMax}-line ceiling.`,
        `A doc is not a measurement log. A series worth watching belongs in observability-worker ` +
          `(Platform Pulse); keep only the figure a rule rests on, with its date, and delete the rest.`
      );
    }
  }

  // Findings carry the exemption's own rule id; the dead-entry sweep runs only for rules that ran.
  for (const e of exemptions) {
    if (!ALL_CHECKS.includes(e.rule)) {
      add('L1', LEDGER, 1, `exemption for \`${e.path}\` names unknown rule \`${e.rule}\`.`, null);
      continue;
    }
    if (!wanted(e.rule)) continue;
    const id = e.rule;
    if (!e.why || !e.measured || !e.expires) {
      add(
        id,
        LEDGER,
        1,
        `exemption for \`${e.path}\` (${e.rule}) needs \`why\`, \`measured\` and \`expires\`.`,
        `An undated exemption is a permanent one.`
      );
    }
    if (e.expires && e.expires < today) {
      add(
        id,
        LEDGER,
        1,
        `exemption for \`${e.path}\` (${e.rule}) expired on ${e.expires}.`,
        `Fix the file and delete the entry, or re-date it in the commit that argues for the extension.`
      );
      continue;
    }
    if (e.rule === 'L6') continue;
    if (!trackedSet.has(e.path)) {
      add(
        id,
        LEDGER,
        1,
        `exemption names \`${e.path}\`, which is not a tracked file.`,
        `Fix the path or delete the entry — an exemption on a file that does not exist gates nothing.`
      );
      continue;
    }
    // A dead exemption must go in the same commit as the file it covered.
    if (e.used === 0) {
      add(
        id,
        LEDGER,
        1,
        `exemption for \`${e.path}\` (${e.rule}) no longer matches anything.`,
        `The file is under its budget now. Delete the entry — that is what makes this list drain.`
      );
    }
  }

  return { findings, notices, docs, exemptions, sizes, areas, areaLedger };
}

/** Advisory ranking of historical narration; L4 gates only unambiguous phrases. */
function report({ docs, sizes, areas, areaLedger }) {
  console.log(`\nDocumentation by area (L7) — bytes and files against each ceiling\n`);
  console.log(
    `  ${'bytes'.padStart(9)} ${'ceiling'.padStart(9)} ${'files'.padStart(5)} ${'max'.padStart(4)}  area`
  );
  for (const [a, s] of [...areas].sort((x, y) => y[1].bytes - x[1].bytes)) {
    const e = areaLedger[a] ?? {};
    console.log(
      `  ${String(s.bytes).padStart(9)} ${String(e.maxBytes ?? '-').padStart(9)} ` +
        `${String(s.files).padStart(5)} ${String(e.maxFiles ?? '-').padStart(4)}  ${a}`
    );
  }

  const rows = [];
  for (const f of docs) {
    if (GENERATED_PREFIXES.some((p) => f.startsWith(p))) continue;
    const src = readFile(f);
    const lines = unfenced(src);
    const narration = lines.filter((l) => NARRATION_MARKERS.test(l)).length;
    const refs = (src.match(/#\d{3,4}/g) ?? []).length;
    if (!narration && !refs) continue;
    rows.push({ f, narration, refs, bytes: Buffer.byteLength(src), lines: lines.length });
  }
  rows.sort((a, b) => b.narration + b.refs - (a.narration + a.refs));
  console.log(`\nHistorical narration, ranked — advisory, gates nothing\n`);
  console.log(`  ${'narr'.padStart(5)} ${'refs'.padStart(5)} ${'bytes'.padStart(8)}  file`);
  for (const r of rows.slice(0, 30)) {
    console.log(
      `  ${String(r.narration).padStart(5)} ${String(r.refs).padStart(5)} ` +
        `${String(r.bytes).padStart(8)}  ${r.f}`
    );
  }
  const totN = rows.reduce((a, r) => a + r.narration, 0);
  const totR = rows.reduce((a, r) => a + r.refs, 0);
  console.log(`\n  ${rows.length} files carry one or both: ${totN} narration lines, ${totR} refs.`);
  const over = [...sizes].filter(([, v]) => v.bytes > v.cap).length;
  console.log(`  ${over} file(s) over a read-cost budget.\n`);
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const result = run(opts);
  const { findings, notices, docs } = result;

  if (opts.report) report(result);

  if (opts.json) {
    // process.exit() would not flush a piped stdout, truncating --json.
    console.log(JSON.stringify({ findings, notices, checked: docs.length }, null, 2));
    process.exitCode = findings.length ? 1 : 0;
    return;
  }

  const noticeLine = () => {
    const near = notices.filter((n) => n.kind === 'near');
    const unarmed = notices.filter((n) => n.kind !== 'near');
    if (unarmed.length) {
      const ids = [...new Set(unarmed.map((n) => n.id))].sort().join(', ');
      console.log(
        `  ${unarmed.length} notice(s) from rules not yet armed (${ids}) — see ` +
          `${LEDGER}'s \`armed\`. They do not block.`
      );
    }
    if (near.length) {
      console.log(
        `  ${near.length} file(s) within ${Math.round((1 - NOTICE_FRACTION) * 100)}% of a budget:`
      );
      for (const n of near.sort((a, b) => a.file.localeCompare(b.file))) {
        console.log(`    ${n.file} — ${n.msg}`);
      }
    }
  };

  if (findings.length === 0) {
    console.log(
      `✓ pnpm run doc-weight:check — ${docs.length} docs, nothing over budget` +
        (opts.only ? ` (${opts.only} only)` : '')
    );
    noticeLine();
    return;
  }

  const byFile = new Map();
  for (const f of findings) {
    if (!byFile.has(f.file)) byFile.set(f.file, []);
    byFile.get(f.file).push(f);
  }
  console.log(
    `✗ pnpm run doc-weight:check — ${findings.length} problem(s) in ${byFile.size} file(s)\n`
  );
  for (const [file, group] of [...byFile].sort()) {
    const bar = '─'.repeat(Math.max(4, 68 - file.length));
    console.log(`── ${file} ${bar}\n`);
    for (const f of group.sort((a, b) => a.line - b.line)) {
      console.log(`  ✗ [${f.id}] :${f.line} — ${f.msg}`);
      if (f.fix) {
        for (const line of String(f.fix).match(/.{1,86}(\s|$)/g) ?? [f.fix]) {
          console.log(`        ${line.trim()}`);
        }
      }
    }
    console.log('');
  }
  noticeLine();
  console.log(`Run one check with:  pnpm run doc-weight:check -- --only L1`);
  console.log(`The worklist:        pnpm run doc-weight:check -- --report`);
  process.exitCode = 1;
}

if (process.argv[1]?.endsWith('check-doc-weight.mjs')) main();
