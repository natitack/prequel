#!/usr/bin/env node
/**
 * scripts-layout:check holds `scripts/` to its family directories; rules L1-L8 are in
 * docs/oracles.md#scripts-layout. The pre-push diff guards match on the same prefixes.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const LEDGER = 'config/scripts-layout.json';
const README = 'scripts/README.md';

const isTest = (rel) => /\.test\.[a-z]+$/.test(rel);
const inTests = (rel) => rel.split('/').includes('__tests__');

/** The directory names in the README's first table, the map. */
export function readmeDirectories(readme) {
  const out = [];
  let inTable = false;
  for (const line of String(readme ?? '').split('\n')) {
    const isRow = line.trimStart().startsWith('|');
    if (!isRow && inTable) break;
    if (!isRow) continue;
    inTable = true;
    const m = /^\s*\|\s*`([^`/]+)\/`\s*\|/.exec(line);
    if (m) out.push(m[1]);
  }
  return out;
}

/** A file's text with whole-line comments removed: what it runs, not what it says. */
const live = (text) =>
  String(text ?? '')
    .split('\n')
    .filter((l) => !/^\s*(#|\/\/|\*|\/\*)/.test(l))
    .join('\n');

/** Does a gate run this path? Comments are stripped first, so a mention alone proves nothing. */
const runByGate = (rel, gateTexts) =>
  [...gateTexts.values()].some((text) => live(text).includes(rel));

const isOracleAlias = (name) => name.endsWith(':check') || name === 'check:product-wiring';
const runByAlias = (rel, scripts) =>
  Object.entries(scripts ?? {}).some(
    ([name, body]) => isOracleAlias(name) && String(body).includes(rel)
  );

function rootRules(files, dirs, ledger, readme, fail) {
  const rootFiles = ledger.rootFiles ?? {};
  for (const name of files) {
    if (!Object.hasOwn(rootFiles, name)) {
      fail(
        'L1',
        `\`scripts/${name}\` sits directly under scripts/ and is not declared in ${LEDGER}'s \`rootFiles\`. Move it into the family directory that matches what it does (the map is the first table of ${README}); only workspace plumbing belongs at this level.`
      );
    }
  }
  for (const name of Object.keys(rootFiles)) {
    if (!files.includes(name))
      fail(
        'L1',
        `${LEDGER} declares \`scripts/${name}\` in \`rootFiles\`, and it is no longer tracked. Remove the entry.`
      );
  }
  const mapped = readmeDirectories(readme);
  for (const dir of dirs) {
    if (!mapped.includes(dir)) {
      fail(
        'L2',
        `\`scripts/${dir}/\` is not a row in the directory table of ${README}. A new family is one row there, in this commit, saying what lives in it — otherwise move the files into an existing family.`
      );
    }
  }
  for (const dir of mapped) {
    if (!dirs.includes(dir))
      fail(
        'L2',
        `${README}'s directory table has a row for \`${dir}/\`, which holds no tracked file under scripts/. Remove the row, or fix its name.`
      );
  }
}

function homeRules(tracked, ledger, fail) {
  const homes = Object.entries(ledger.homes ?? {});
  const homeDirs = [...new Set(homes.map(([, dir]) => dir))];
  const strays = ledger.strays ?? {};
  for (const rel of tracked) {
    const sub = rel.slice('scripts/'.length);
    if (inTests(sub)) continue;
    const base = path.posix.basename(sub);
    const dir = path.posix.dirname(sub);
    const home = homes.find(([prefix]) => base.startsWith(prefix));
    if (home && dir !== home[1]) {
      fail(
        'L3',
        `\`${rel}\` carries the \`${home[0]}\` prefix, whose home is \`scripts/${home[1]}/\`. Move it there, so the directory says what the prefix says — or rename it if it is not one.`
      );
    }
    if (
      homeDirs.includes(dir) &&
      !homes.some(([prefix, d]) => d === dir && base.startsWith(prefix)) &&
      !Object.hasOwn(strays, sub)
    ) {
      const want = homes
        .filter(([, d]) => d === dir)
        .map(([p]) => `\`${p}\``)
        .join(' or ');
      fail(
        'L4',
        `\`${rel}\` sits in \`scripts/${dir}/\` without its ${want} prefix. Rename it, move it to the family it belongs to, or declare it in ${LEDGER}'s \`strays\` with the reason it lives here.`
      );
    }
  }
  for (const sub of Object.keys(strays)) {
    if (!tracked.includes(`scripts/${sub}`))
      fail(
        'L4',
        `${LEDGER} declares \`scripts/${sub}\` in \`strays\`, and it is no longer tracked. Remove the entry.`
      );
  }
}

function testRules(tracked, fail) {
  for (const rel of tracked) {
    if (!isTest(rel)) continue;
    const dir = path.posix.dirname(rel);
    if (path.posix.basename(dir) !== '__tests__') {
      fail(
        'L5',
        `\`${rel}\` is a test suite outside a \`__tests__/\` directory, so vitest's \`**/__tests__/*.test.mjs\` never collects it and it passes by not running. Move it to \`${dir}/__tests__/\`.`
      );
    } else if (dir === 'scripts/__tests__' && rel.endsWith('.test.mjs')) {
      fail(
        'L5',
        `\`${rel}\` is a vitest suite in scripts/__tests__/, which holds the shell suites ci.yml names one by one. Move it to its family's own \`scripts/<family>/__tests__/\`.`
      );
    }
  }
}

function oracleRules(tracked, ledger, { gateTexts, scripts }, readFile, fail) {
  const unwired = ledger.unwiredOracles ?? {};
  const oracles = tracked.filter((rel) => path.posix.dirname(rel) === 'scripts/oracles');
  // Seeded from the gates, then closed over oracles a wired oracle runs —
  // validate-migrations.sh is the gate for check-migration-safety.sh.
  const wiredSet = new Set(
    oracles.filter((rel) => runByGate(rel, gateTexts) || runByAlias(rel, scripts))
  );
  for (let grew = true; grew;) {
    grew = false;
    const bodies = [...wiredSet].map((rel) => live(readFile(rel)));
    for (const rel of oracles) {
      if (!wiredSet.has(rel) && bodies.some((b) => b.includes(rel))) {
        wiredSet.add(rel);
        grew = true;
      }
    }
  }
  for (const rel of oracles) {
    const sub = rel.slice('scripts/'.length);
    const wired = wiredSet.has(rel);
    if (!wired && !Object.hasOwn(unwired, sub)) {
      fail(
        'L6',
        `\`${rel}\` is in scripts/oracles/ and no gate runs it: nothing under .husky/ or .github/ invokes it and no \`*:check\` alias in package.json does. Wire it into a gate (AGENTS.md § Adding New Oracles), move it out of oracles/ if it is not an oracle, or declare it in ${LEDGER}'s \`unwiredOracles\` saying why it runs nowhere.`
      );
    }
    if (wired && Object.hasOwn(unwired, sub)) {
      fail(
        'L6',
        `${LEDGER} declares \`${rel}\` in \`unwiredOracles\`, and a gate now runs it. Remove the entry.`
      );
    }
  }
  for (const sub of Object.keys(unwired)) {
    if (!tracked.includes(`scripts/${sub}`))
      fail(
        'L6',
        `${LEDGER} declares \`scripts/${sub}\` in \`unwiredOracles\`, and it is no longer tracked. Remove the entry.`
      );
  }
}

function archiveRules(tracked, ledger, readFile, fail) {
  const home = (ledger.homes ?? {})['backfill-'];
  if (!home) return;
  for (const rel of tracked.filter((r) => path.posix.dirname(r) === `scripts/${home}`)) {
    const head = String(readFile(rel) ?? '')
      .split('\n')
      .slice(0, 60)
      .join('\n');
    if (!/^\s*(\*|\/\/|#)?\s*Ran:\s*(\d{4}-\d{2}-\d{2}|unrecorded)/m.test(head)) {
      fail(
        'L7',
        `\`${rel}\` is an archived backfill with no \`Ran:\` line in its header. Add \` * Ran: YYYY-MM-DD <where>\` — or \`Ran: unrecorded\` and what is known — so the next reader knows whether running it again is a no-op or a first run.`
      );
    }
  }
}

function ledgerRules(ledger, fail) {
  for (const key of ['rootFiles', 'strays', 'unwiredOracles', 'homes']) {
    for (const [name, why] of Object.entries(ledger[key] ?? {})) {
      if (typeof why !== 'string' || why.trim() === '') {
        fail(
          'L8',
          `${LEDGER} declares \`${name}\` in \`${key}\` with no stated reason. The reason is the point of the entry: a bare name is a silencer.`
        );
      }
    }
  }
}

/** Every finding, in rule order, as `{ id, msg }`. Pure: the caller does the I/O. */
export function checkLayout({ tracked, ledger, readme, gateTexts, scripts, readFile }) {
  const found = [];
  const fail = (id, msg) => found.push({ id, msg });
  const under = tracked.filter((rel) => rel.startsWith('scripts/'));
  const files = under.map((r) => r.slice(8)).filter((r) => !r.includes('/'));
  const dirs = [
    ...new Set(
      under
        .map((r) => r.slice(8))
        .filter((r) => r.includes('/'))
        .map((r) => r.split('/')[0])
    ),
  ];

  if (files.length === 0 || dirs.length === 0) {
    fail(
      'L8',
      `\`git ls-files scripts\` reported ${files.length} file(s) and ${dirs.length} directory(ies) under scripts/ — this oracle is reading the wrong tree. An empty layout is not a clean one.`
    );
  }
  if (readmeDirectories(readme).length === 0) {
    fail(
      'L8',
      `${README} has no directory table (rows like \`| \\\`oracles/\\\` | … |\`) as its first table, so there is no map to hold the tree to.`
    );
  }
  rootRules(files, dirs, ledger, readme, fail);
  homeRules(under, ledger, fail);
  testRules(under, fail);
  oracleRules(under, ledger, { gateTexts, scripts }, readFile, fail);
  archiveRules(under, ledger, readFile, fail);
  ledgerRules(ledger, fail);

  const order = (p) => Number(p.id.slice(1));
  return found
    .map((p, i) => ({ ...p, i }))
    .sort((a, b) => order(a) - order(b) || a.i - b.i)
    .map(({ id, msg }) => ({ id, msg }));
}

/** The real inputs, read from the repository at `root`. */
export function collectInputs(root) {
  const read = (rel) => {
    try {
      return fs.readFileSync(path.join(root, rel), 'utf8');
    } catch {
      return null;
    }
  };
  const ls = (...args) =>
    execFileSync('git', ['ls-files', '-z', ...args], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    })
      .split('\0')
      .filter(Boolean);
  const gateTexts = new Map();
  for (const f of ls('.husky', '.github')) {
    const text = read(f);
    if (text !== null) gateTexts.set(f, text);
  }
  return {
    tracked: ls('scripts'),
    ledger: JSON.parse(read(LEDGER) ?? 'null') ?? {},
    readme: read(README) ?? '',
    gateTexts,
    scripts: JSON.parse(read('package.json') ?? '{}').scripts ?? {},
    readFile: read,
  };
}

function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  let inputs;
  try {
    inputs = collectInputs(root);
  } catch (err) {
    console.error(`✗ scripts-layout:check\n  L8  could not read the inputs — ${err.message}`);
    process.exit(1);
  }
  const problems = checkLayout(inputs);
  if (problems.length > 0) {
    console.error('✗ scripts-layout:check');
    for (const p of problems) console.error(`  ${p.id}  ${p.msg}`);
    console.error(
      `\n  ${problems.length} problem(s). The ledger is ${LEDGER}; the map is ${README}.`
    );
    process.exit(1);
  }
  const n = inputs.tracked.length;
  const families = readmeDirectories(inputs.readme).length;
  console.log(
    `✓ scripts-layout:check — ${n} files under scripts/, in ${families} directories the map in ${README} names`
  );
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url)
  main();
