#!/usr/bin/env node
/**
 * `worktree-root:check`: one worktree root, outside the checkout, that adapters and docs agree on.
 * W1: each harness adapter grants the root of `wt_worktree_root` (Zed reads no project setting).
 * W2: the root sits outside the working tree, so no tool needs an exclusion for it.
 * W3: no tracked markdown tells anyone to `git worktree add` anywhere else.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const problems = [];
const fail = (id, msg, fix) => problems.push(`  [${id}] ${msg}${fix ? `\n        ${fix}` : ''}`);

const git = (args) => execFileSync('git', args, { cwd: REPO, encoding: 'utf8' });

// The fixed `HOME` keeps W1's string comparison machine-independent; the real `HOME` serves W2.
// `PREQUEL_WORKTREE_ROOT` is stripped: the committed default is gated, not a local override.
const rootUnder = (env) =>
  execFileSync('bash', ['-c', '. scripts/lib/worktree.sh && wt_worktree_root'], {
    cwd: REPO,
    encoding: 'utf8',
    env,
  }).trim();

const FIXED_HOME = '/__home__';
const canonical = rootUnder({
  ...process.env,
  HOME: FIXED_HOME,
  XDG_DATA_HOME: '',
  PREQUEL_WORKTREE_ROOT: '',
});
const actual = rootUnder({ ...process.env, PREQUEL_WORKTREE_ROOT: '' });

const normalise = (v) =>
  v
    .replace(/\/+$/, '')
    .replace(/^~(?=\/|$)/, FIXED_HOME)
    .replace(/^\$\{?HOME\}?(?=\/|$)/, FIXED_HOME)
    .replace(/^\$\{?XDG_DATA_HOME\}?(?=\/|$)/, `${FIXED_HOME}/.local/share`);

// `actual` is accepted locally, but a committed absolute path matches no other machine.
const isRoot = (v) => {
  const n = normalise(v);
  return n === canonical || n === actual;
};
const isUnderRoot = (v) => {
  const n = normalise(v);
  return isRoot(v) || n.startsWith(`${canonical}/`) || n.startsWith(`${actual}/`);
};

const readJsonc = (rel) => {
  const raw = fs.readFileSync(path.join(REPO, rel), 'utf8');
  // Whole-line `//` comments only: anchoring keeps a `//` inside a URL string intact.
  return JSON.parse(raw.replace(/^\s*\/\/.*$/gm, ''));
};

const claude = readJsonc('.claude/settings.json');
const extraDirs = claude?.permissions?.additionalDirectories ?? [];
if (!extraDirs.some(isRoot)) {
  fail(
    'W1',
    `.claude/settings.json permissions.additionalDirectories does not grant the worktree root.`,
    `Add "~${canonical.slice(FIXED_HOME.length)}" — the tilde form, not an absolute path: a committed /home/<you> matches nobody else's machine. Without the grant, Claude Code cannot edit files in a worktree from a session started in the main checkout.`
  );
}

const top = git(['rev-parse', '--show-toplevel']).trim();
if (actual === top || actual.startsWith(`${top}/`)) {
  fail(
    'W2',
    `the worktree root resolves to ${actual}, which is INSIDE this checkout (${top}).`,
    `Nesting worktrees in the tree means every repo-walking tool needs its own exclusion — eslint, prettier, the doc-rot gate and both editors' watchers all did, and two of them were never added. Put the root outside the checkout.`
  );
}

const VALUE_FLAGS = new Set(['-b', '-B', '--branch', '--base', '--reason', '--lock-reason']);

const destinationOf = (argstr) => {
  const toks = argstr.trim().split(/\s+/).filter(Boolean);
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (VALUE_FLAGS.has(t)) {
      i++;
      continue;
    }
    if (t.startsWith('-')) continue;
    return t;
  }
  return null;
};

const acceptable = (dest) => {
  if (!dest) return true; // `git worktree add` named without a destination: prose.
  if (dest.startsWith('"$(') || dest.startsWith('$(')) return true; // command substitution
  if (/^["']?<[^>]+>["']?$/.test(dest)) return true; // a bare <placeholder>
  return isUnderRoot(dest.replace(/^["']|["']$/g, ''));
};

// Prose that mentions the command is not a command someone will paste: only code spans count.
const codeSpans = (text) => {
  const out = [];
  const lines = text.split('\n');
  let fenced = false;
  lines.forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      return;
    }
    if (fenced) {
      out.push({ line: i + 1, code: line });
      return;
    }
    for (const m of line.matchAll(/`([^`]+)`/g)) out.push({ line: i + 1, code: m[1] });
  });
  return out;
};

const tracked = git(['ls-files']).trim().split('\n');
for (const file of tracked.filter((f) => f.endsWith('.md'))) {
  const text = fs.readFileSync(path.join(REPO, file), 'utf8');
  for (const { line, code } of codeSpans(text)) {
    const m = code.match(/git worktree add\b(.*)$/);
    if (!m) continue;
    const dest = destinationOf(m[1]);
    if (acceptable(dest)) continue;
    fail(
      'W3',
      `${file}:${line} tells the reader to create a worktree at \`${dest}\`, which is not under the worktree root.`,
      `Use \`pnpm run worktree:new <slug>\`. Four of the seven harnesses this repo targets have no worktree command of their own, so this line is their implementation.`
    );
  }
}

if (problems.length) {
  console.error('✗ worktree-root:check');
  for (const p of problems) console.error(p);
  console.error(
    `\n  ${problems.length} problem(s). The one definition is \`wt_worktree_root\` in scripts/lib/worktree.sh.`
  );
  process.exit(1);
}

console.log(`✓ worktree-root:check — root ${actual}, outside ${top}; adapters and docs agree`);
