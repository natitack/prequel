#!/usr/bin/env node

/**
 * Oracle: every gated `:check` script is named in AGENTS.md and wired into a hook or workflow.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expandOracles, loadOraclesIfAny } from '../lib/ci-oracles.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const AGENTS = 'AGENTS.md';

const CATALOGUE = 'docs/oracles.md';
const asJson = process.argv.includes('--json');

const read = (rel) => {
  try {
    return readFileSync(join(ROOT, rel), 'utf8');
  } catch {
    return null;
  }
};

/** Whole-token match: `secrets:check` prefixes `secrets:check:remote`, so `includes` fails. */
const BOUND = '[A-Za-z0-9._:/-]';
export function namesExactly(text, needle) {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<!${BOUND})${escaped}(?!${BOUND})`).test(String(text ?? ''));
}

/** The executable part of a gate file, or null for prose and config (which invoke nothing). */
export function executableText(file, text) {
  const lines = String(text ?? '').split('\n');

  if (file.startsWith('.husky/') || file.endsWith('.sh')) {
    return lines.filter((l) => !/^\s*#/.test(l)).join('\n');
  }

  if (!/^\.github\/(workflows\/[^/]+|actions\/[^/]+\/action)\.ya?ml$/.test(file)) return null;

  const out = [];
  let blockCol = null;
  for (const line of lines) {
    if (/^\s*#/.test(line)) continue;
    if (blockCol !== null) {
      const indent = line.search(/\S/);
      if (indent === -1 || indent > blockCol) {
        out.push(line);
        continue;
      }
      blockCol = null;
    }
    const m = /^(\s*)(- )?(run|uses):(.*)$/.exec(line);
    if (m === null) continue;
    out.push(line);
    if (/^[|>][-+0-9]*\s*$/.test(m[4].trim())) blockCol = m[1].length + (m[2] ? 2 : 0);
  }
  return out.join('\n');
}

/** Every tracked gate file under `.husky/` and `.github/`, reduced to its executable part. */
function gateSources() {
  const files = execFileSync('git', ['ls-files', '.husky', '.github'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean);
  // `oracles:run` runs the list in `.github/ci-oracles.json`, so a gate naming it names them all.
  const oracles = loadOraclesIfAny(ROOT);
  const byFile = new Map();
  for (const f of files) {
    const text = read(f);
    if (text === null) continue;
    const runnable = executableText(f, text);
    if (runnable !== null) {
      byFile.set(f, expandOracles(runnable, oracles));
    }
  }
  return byFile;
}

/** The derivation `scripts/mcp/mcp-server.mjs` uses for `run_oracle`, kept identical in shape. */
function deriveOracles(scripts) {
  return Object.keys(scripts)
    .filter((name) => name.endsWith(':check') || name === 'check:product-wiring')
    .sort();
}

/** The `scripts/<file>` paths a pnpm script body invokes. */
const scriptPaths = (body) => [...body.matchAll(/scripts\/[A-Za-z0-9._/-]+/g)].map((m) => m[0]);

/**
 * Every alias that runs the same backing script. A sibling counts only when narrowed to
 * `<alias>:<suffix>`, since `provision:domain` and `provision:domain:check` share a script.
 */
function siblingAliases(scripts, name) {
  const mine = new Set(scriptPaths(scripts[name] ?? ''));
  if (mine.size === 0) return [];
  return Object.entries(scripts)
    .filter(
      ([other, body]) =>
        other !== name && other.startsWith(`${name}:`) && scriptPaths(body).some((p) => mine.has(p))
    )
    .map(([other]) => other);
}

/** The catalogue's `### <title>` sections, as title -> body. */
function catalogueSections(text) {
  const out = new Map();
  let title = null;
  let buf = [];
  for (const line of text.split('\n')) {
    const m = line.match(/^###\s+(.+?)\s*$/);
    if (m) {
      if (title !== null) out.set(title, buf.join('\n'));
      title = m[1];
      buf = [];
    } else if (title !== null) {
      buf.push(line);
    }
  }
  if (title !== null) out.set(title, buf.join('\n'));
  return out;
}

/** Markdown with table rows blanked, not deleted: line numbers survive and tables stay separate. */
const prose = (md) =>
  md
    .split('\n')
    .map((line) => (line.trimStart().startsWith('|') ? '' : line))
    .join('\n');

/**
 * Why this oracle may skip being a gate: the prose sentence in AGENTS.md that disclaims it. Prose,
 * since a table's rows would join into one paragraph and exempt every alias it names. Source is not
 * sniffed: the heuristics misjudged it, so the sentence is the argument.
 */
function exemptionFor(name, agentsText) {
  for (const para of prose(agentsText).split(/\n\s*\n/)) {
    if (!para.includes(name)) continue;
    if (/NOT an oracle|not an oracle|are NOT oracles|not oracles/.test(para)) {
      const first = para.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();
      return first.length > 150 ? `${first.slice(0, 150)}…` : first;
    }
  }
  return null;
}

const pkg = JSON.parse(read('package.json'));
const scripts = pkg.scripts ?? {};
const oracles = deriveOracles(scripts);
const gates = gateSources();
const agents = read(AGENTS);
const catalogue = read(CATALOGUE);

const problems = [];
const rows = [];

if (agents === null) {
  console.error(`oracle-wiring: ${AGENTS} is missing — it is where the oracle table lives.`);
  process.exit(2);
}
if (catalogue === null) {
  console.error(
    `oracle-wiring: ${CATALOGUE} is missing — ${AGENTS}'s index promises an account there ` +
      `for every oracle it names.`
  );
  process.exit(2);
}
const sections = catalogueSections(catalogue);
if (sections.size === 0) {
  console.error(
    `oracle-wiring: ${CATALOGUE} has no "### " sections. Its shape changed and O4 stopped ` +
      `asserting anything, which is worse than it failing.`
  );
  process.exit(2);
}
if (oracles.length === 0) {
  console.error(
    'oracle-wiring: derived ZERO oracles from package.json — the rule stopped matching.'
  );
  process.exit(2);
}

for (const name of oracles) {
  const body = scripts[name];
  const needles = [name, ...siblingAliases(scripts, name), ...scriptPaths(body)];
  const where = [...gates.entries()]
    .filter(([, text]) => needles.some((n) => namesExactly(text, n)))
    .map(([file]) => file);

  const wired = where.length > 0;
  const inHook = where.some((f) => f.startsWith('.husky/'));
  const documented = namesExactly(agents, name);
  // O4's evidence: a section counts when its body names the alias, not its title.
  const account = [...sections.entries()].find(([, body]) => namesExactly(body, name))?.[0] ?? null;
  // Asked only when nothing runs it.
  const exemption = wired ? null : exemptionFor(name, agents);

  rows.push({ name, wired, inHook, documented, exempt: exemption, account });

  // O1 — documented as a gate, wired into nothing.
  if (!wired && !exemption) {
    problems.push({
      id: 'O1',
      name,
      message:
        `is wired into NEITHER .husky/ nor .github/ — nothing runs it, so nothing would ` +
        `notice if what it checks broke`,
      fix:
        `add it to .husky/pre-push (diff-gated) and to .github/ci-oracles.json — ` +
        `or, if it cannot be a gate, say so in ${AGENTS} in a paragraph that names it ` +
        `and the words "NOT an oracle", as the runner:* scripts already do`,
    });
  }

  // O2: runs in a gate, documented nowhere: the next reader may delete it as dead.
  if (wired && !documented) {
    problems.push({
      id: 'O2',
      name,
      message: `runs in ${where.join(', ')} but is not named anywhere in ${AGENTS}`,
      fix: `add a row for it to the oracle table in ${AGENTS}`,
    });
  }

  // O4: an index row with no section behind it; the row stays one line by design.
  if (wired && documented && !account) {
    problems.push({
      id: 'O4',
      name,
      message: `is indexed in ${AGENTS} but no "### " section of ${CATALOGUE} names it`,
      fix:
        `add a "### <Oracle name>" section to ${CATALOGUE} whose body names \`${name}\` — ` +
        `the ${AGENTS} row is a one-line summary and promises the full account there`,
    });
  }

  if (!wired && exemption && !documented) {
    rows[rows.length - 1].note = 'exempt and undocumented (fine)';
  }
}

// O3: a table command that is not what runs; only `bash scripts/X.sh` forms are checked.
for (const match of `${agents}\n${catalogue}`.matchAll(/`bash (scripts\/[A-Za-z0-9._/-]+\.sh)`/g)) {
  const path = match[1];
  const invoked = [...gates.values()].some((text) => namesExactly(text, path));
  if (!invoked) {
    problems.push({
      id: 'O3',
      name: path,
      message:
        `${AGENTS} gives \`bash ${path}\` as an oracle's command, but no gate invokes that file — ` +
        `following the documented command runs something different from the gate`,
      fix: `name the script the gate actually runs, or wire this one in`,
    });
  }
}

if (asJson) {
  console.log(JSON.stringify({ oracles: rows, problems }, null, 2));
  process.exit(problems.length > 0 ? 1 : 0);
}

if (problems.length > 0) {
  for (const p of problems) {
    console.error(`  ✗ [${p.id}] ${p.name} — ${p.message}`);
    console.error(`        ${p.fix}\n`);
  }
  console.error(
    `${problems.length} problem(s). ${AGENTS} says every oracle runs in a gate and has an ` +
      `account in ${CATALOGUE}; make that true.`
  );
  process.exit(1);
}

const gated = rows.filter((r) => r.wired).length;
const exempt = rows.filter((r) => r.exempt).length;
console.log(
  `✅ oracle wiring: ${gated} of ${rows.length} oracle(s) run in a gate and are documented ` +
    `(${exempt} exempt by rule).`
);
