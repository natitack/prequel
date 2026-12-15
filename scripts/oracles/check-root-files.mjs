#!/usr/bin/env node
/**
 * Every tracked root file and directory is declared with a reason: an inert file breaks no test.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LEDGER = 'config/root-files.json';

const problems = [];
const fail = (id, msg) => problems.push(`  ${id}  ${msg}`);

/** Every tracked path, NUL-separated so a filename containing a newline cannot lie. */
function trackedPaths() {
  const out = execFileSync('git', ['ls-files', '-z'], {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return out.split('\0').filter(Boolean);
}

/** A name that looks like an unquoted glob that matched nothing; it only words the finding. */
const looksLikeGlob = (name) => /[*?[\]]/.test(name);

let ledger;
try {
  ledger = JSON.parse(fs.readFileSync(path.join(REPO, LEDGER), 'utf8'));
} catch (err) {
  console.error(`✗ root-files:check\n  ${LEDGER} is missing or unparseable — ${err.message}`);
  process.exit(1);
}

const declaredFiles = ledger.files ?? {};
const declaredDirs = ledger.directories ?? {};

const tracked = trackedPaths();
const rootFiles = tracked.filter((p) => !p.includes('/')).sort();
const rootDirs = [
  ...new Set(tracked.filter((p) => p.includes('/')).map((p) => p.split('/')[0])),
].sort();

// R5 — refuse zero. An empty derivation is a broken oracle, not a clean root.
if (rootFiles.length === 0 || rootDirs.length === 0) {
  fail(
    'R5',
    `\`git ls-files\` reported ${rootFiles.length} root file(s) and ${rootDirs.length} root directory(ies) — this oracle is reading the wrong tree, or git is not answering. A clean root is not one that is empty.`
  );
}

for (const name of rootFiles) {
  if (Object.hasOwn(declaredFiles, name)) continue;
  const why = looksLikeGlob(name)
    ? ` Its name contains a glob character, so this is very likely an unquoted redirect (\`> $x-*\`) that matched nothing and created the pattern as a filename — delete it rather than declaring it.`
    : '';
  fail(
    'R1',
    `\`${name}\` is tracked at the repository root and is not declared in ${LEDGER}.${why} If it belongs there, add one line saying why, in this commit.`
  );
}

for (const name of Object.keys(declaredFiles)) {
  if (rootFiles.includes(name)) continue;
  fail(
    'R2',
    `${LEDGER} declares \`${name}\`, which is no longer tracked at the repository root. Remove the entry — a ledger that keeps describing what is gone stops being evidence of anything.`
  );
}

for (const name of rootDirs) {
  if (Object.hasOwn(declaredDirs, name)) continue;
  fail(
    'R3',
    `\`${name}/\` is a tracked top-level directory and is not declared in ${LEDGER}. A stray directory is rarer than a stray file and worse — every tool that walks the tree pays for the subtree behind it.`
  );
}

for (const name of Object.keys(declaredDirs)) {
  if (rootDirs.includes(name)) continue;
  fail(
    'R4',
    `${LEDGER} declares \`${name}/\`, which no longer holds any tracked file. Remove the entry.`
  );
}

// A declaration needs a reason, so the ledger cannot become a silencer.
for (const [kind, entries] of [
  ['file', declaredFiles],
  ['directory', declaredDirs],
]) {
  for (const [name, why] of Object.entries(entries)) {
    if (typeof why === 'string' && why.trim().length > 0) continue;
    fail(
      'R6',
      `${LEDGER} declares the ${kind} \`${name}\` with no stated reason. The sentence is the point of the entry: without it this ledger is a list of names anything can be added to.`
    );
  }
}

if (problems.length) {
  console.error('✗ root-files:check');
  for (const p of problems) console.error(p);
  console.error(`\n  ${problems.length} problem(s). The ledger is ${LEDGER}.`);
  process.exit(1);
}

console.log(
  `✓ root-files:check — ${rootFiles.length} root files and ${rootDirs.length} top-level directories, each declared in ${LEDGER}`
);
