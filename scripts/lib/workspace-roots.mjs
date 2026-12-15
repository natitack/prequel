#!/usr/bin/env node
// The one reader of pnpm-workspace.yaml, with no `yaml` dependency: that costs seconds on 9p.
// Anything it cannot read is refused, never dropped, so a narrower answer is never silent.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Repo root, from this file's location: scripts/lib/ -> ../.. */
const DEFAULT_ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));

/**
 * The declared entries, verbatim. An empty list would read as "no workspaces", so it is a refusal.
 * @param {string} [root] repository root
 * @returns {string[]} entries as written, e.g. ['workers/*', 'scripts']
 */
export function workspaceGlobs(root = DEFAULT_ROOT) {
  const file = join(root, 'pnpm-workspace.yaml');
  if (!existsSync(file)) {
    throw new Error(`no pnpm-workspace.yaml at ${file}`);
  }
  const entries = parsePackagesList(readFileSync(file, 'utf8'));
  if (entries.length === 0) {
    throw new Error('pnpm-workspace.yaml has no non-empty `packages:` list');
  }
  return entries;
}

/**
 * The `packages:` list out of a pnpm-workspace.yaml, and nothing else.
 * @param {string} text file contents
 * @returns {string[]} the entries, unquoted and trimmed
 */
export function parsePackagesList(text) {
  const lines = text.split('\n');
  let i = 0;
  let flow = null;
  let found = false;
  for (; i < lines.length; i += 1) {
    const m = /^packages:(.*)$/.exec(lines[i]);
    if (m === null) continue;
    const rest = stripComment(m[1]).trim();
    if (rest !== '') flow = rest;
    found = true;
    i += 1;
    break;
  }
  if (!found) throw new Error('pnpm-workspace.yaml has no `packages:` key');

  if (flow !== null) {
    if (!flow.startsWith('[') || !flow.endsWith(']')) {
      throw new Error(`pnpm-workspace.yaml: cannot read \`packages: ${flow}\``);
    }
    return flow
      .slice(1, -1)
      .split(',')
      .map((s) => unquote(s.trim()))
      .filter((s) => s !== '');
  }

  const out = [];
  for (; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*(#|$)/.test(line)) continue;
    if (/^\S/.test(line)) break;
    const item = /^\s+-\s*(.*)$/.exec(line);
    if (item === null) {
      throw new Error(
        `pnpm-workspace.yaml line ${i + 1}: not a list item and not a new key — ${line.trim()}`
      );
    }
    const value = unquote(stripComment(item[1]).trim());
    if (value === '') {
      throw new Error(`pnpm-workspace.yaml line ${i + 1}: empty list entry`);
    }
    out.push(value);
  }
  return out;
}

// A `#` starts a comment only after whitespace, as in YAML, so `dir#x` survives.
function stripComment(s) {
  let quote = null;
  for (let k = 0; k < s.length; k += 1) {
    const c = s[k];
    if (quote !== null) {
      if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      continue;
    }
    if (c === '#' && (k === 0 || /\s/.test(s[k - 1]))) return s.slice(0, k);
  }
  if (quote !== null) throw new Error(`pnpm-workspace.yaml: unterminated ${quote} in \`${s}\``);
  return s;
}

function unquote(s) {
  if (s.length >= 2 && (s[0] === "'" || s[0] === '"') && s[s.length - 1] === s[0]) {
    return s.slice(1, -1);
  }
  if (s.startsWith("'") || s.startsWith('"') || s.endsWith("'") || s.endsWith('"')) {
    // A half-quoted entry is refused, not resolved as a directory that never exists.
    throw new Error(`pnpm-workspace.yaml: unbalanced quotes in \`${s}\``);
  }
  return s;
}

/**
 * Workspace directories, repo-relative, sorted. `scripts` is a literal root, not a glob.
 * @param {string} [root] repository root
 * @returns {string[]} e.g. ['packages/shared', 'scripts', 'workers/notes-worker']
 */
export function workspaceRoots(root = DEFAULT_ROOT) {
  const found = new Set();
  for (const entry of workspaceGlobs(root)) {
    if (entry.startsWith('!')) {
      // A wrong answer would be worse than none, so negated patterns are refused.
      throw new Error(`workspace entry \`${entry}\`: negated patterns are not supported here`);
    }
    const deep = entry.endsWith('/**');
    const shallow = entry.endsWith('/*');
    if (entry.includes('*') && !deep && !shallow) {
      throw new Error(
        `workspace entry \`${entry}\`: only a trailing \`/*\` or \`/**\` glob is understood`
      );
    }
    if (deep || shallow) {
      const base = entry.slice(0, entry.length - (deep ? 3 : 2));
      collect(root, base, deep, found);
      continue;
    }
    const dir = entry.replace(/\/+$/, '');
    if (existsSync(join(root, dir, 'package.json'))) found.add(dir);
  }
  return [...found].sort();
}

function collect(root, base, deep, found) {
  const abs = join(root, base);
  let entries;
  try {
    entries = readdirSync(abs, { withFileTypes: true });
  } catch {
    // A glob root missing from a checkout is not an error: `lab/*` may not exist.
    return;
  }
  for (const child of entries) {
    if (!child.isDirectory() || child.name === 'node_modules') continue;
    const rel = `${base}/${child.name}`;
    if (existsSync(join(root, rel, 'package.json'))) {
      found.add(rel);
      if (!deep) continue;
    }
    if (deep) collect(root, rel, true, found);
  }
}

/**
 * Whether a vitest run here would find a test file, wherever it lives, not only under `test/`.
 * @param {string} dir repo-relative workspace directory
 * @param {string} [root] repository root
 */
export function hasTestFiles(dir, root = DEFAULT_ROOT) {
  return anyTestFile(join(root, dir), 0);
}

const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage', '.turbo', '.wrangler', '.git']);

// A root `e2e/` holds Playwright specs that `pnpm test` never runs. A deeper one is not skipped.
const ROOT_ONLY_SKIP = new Set(['e2e']);

function anyTestFile(abs, depth) {
  if (depth > 6) return false;
  let entries;
  try {
    entries = readdirSync(abs, { withFileTypes: true });
  } catch {
    return false;
  }
  for (const e of entries) {
    if (e.isFile() && TEST_FILE.test(e.name)) return true;
  }
  for (const e of entries) {
    if (!e.isDirectory() || SKIP_DIRS.has(e.name)) continue;
    if (depth === 0 && ROOT_ONLY_SKIP.has(e.name)) continue;
    if (anyTestFile(join(abs, e.name), depth + 1)) return true;
  }
  return false;
}

/** The deepest workspace root above `rel`, else its top-level directory, or `.`. */
export function areaOf(rel, wsRoots) {
  let best = null;
  for (const ws of wsRoots) {
    if (rel.startsWith(`${ws}/`) && (!best || ws.length > best.length)) best = ws;
  }
  if (best) return best;
  const parts = rel.split('/');
  return parts.length === 1 ? '.' : parts[0];
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const rootAt = argv.indexOf('--root');
  const root = rootAt !== -1 ? resolve(argv[rootAt + 1] ?? '.') : DEFAULT_ROOT;
  try {
    const out = argv.includes('--globs') ? workspaceGlobs(root) : workspaceRoots(root);
    if (out.length === 0) {
      process.stderr.write('workspace-roots: resolved no workspaces at all\n');
      process.exit(2);
    }
    process.stdout.write(`${out.join('\n')}\n`);
  } catch (err) {
    process.stderr.write(`workspace-roots: ${err.message}\n`);
    process.exit(2);
  }
}
