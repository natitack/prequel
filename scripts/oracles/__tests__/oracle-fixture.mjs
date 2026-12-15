/**
 * Fixture trees for oracles that find the repository from their own location. `stage()`
 * copies a module and its relative `scripts/` imports, since a symlink would resolve to the
 * real path and carry `ROOT` with it. `mirror()` and `edit()` build cheap trees from the real one.
 */
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { REPO_ROOT } from '../../lib/repo-root.mjs';

export const REPO = REPO_ROOT.replace(/\/$/, '');

/** A temp-dir factory whose `cleanup` removes every tree it made. */
export function fixtureTrees(prefix) {
  const made = [];
  return {
    tree() {
      const dir = mkdtempSync(join(tmpdir(), `${prefix}-`));
      made.push(dir);
      return dir;
    },
    cleanup() {
      for (const dir of made) rmSync(dir, { recursive: true, force: true });
    },
  };
}

export function write(root, rel, text) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
}

const RELATIVE_IMPORT = /^\s*(?:import|export)\b[^;'"]*?(?:from\s*)?['"](\.{1,2}\/[^'"]+)['"]/gm;

/** Copies `rel` and its relative `scripts/` imports; `link()` provides what leaves `scripts/`. */
export function stage(root, rel) {
  const target = join(root, rel);
  if (existsSync(target)) return target;
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(join(REPO, rel), target);
  if (/\.m?js$/.test(rel)) {
    for (const [, spec] of readFileSync(join(REPO, rel), 'utf8').matchAll(RELATIVE_IMPORT)) {
      const next = relative(REPO, resolve(REPO, dirname(rel), spec));
      if (next.startsWith('scripts/')) stage(root, next);
    }
  }
  linkModules(root);
  return target;
}

/** Bare imports from a staged copy resolve through these, as they would in place. */
function linkModules(root) {
  for (const rel of ['node_modules', 'scripts/node_modules']) {
    if (existsSync(join(REPO, rel)) && !existsSync(join(root, rel))) link(root, rel);
  }
}

export function link(root, rel) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  symlinkSync(join(REPO, rel), join(root, rel));
}

export function mirror(root, rel, depth = 0) {
  mkdirSync(join(root, rel), { recursive: true });
  for (const entry of readdirSync(join(REPO, rel), { withFileTypes: true })) {
    const child = rel ? `${rel}/${entry.name}` : entry.name;
    if (existsSync(join(root, child))) continue;
    if (entry.isDirectory() && depth > 0) mirror(root, child, depth - 1);
    else link(root, child);
  }
}

function materialize(root, rel) {
  const parts = rel.split('/');
  for (let i = 1; i <= parts.length; i++) {
    const at = join(root, ...parts.slice(0, i));
    if (!existsSync(at) || !lstatSync(at).isSymbolicLink()) continue;
    const target = readlinkSync(at);
    unlinkSync(at);
    if (i === parts.length) {
      copyFileSync(target, at);
    } else {
      mkdirSync(at);
      for (const name of readdirSync(target)) symlinkSync(join(target, name), join(at, name));
    }
  }
}

/** Rewrite `root/rel` through `change`, which must alter it: a no-op edit is a broken case. */
export function edit(root, rel, change) {
  materialize(root, rel);
  const before = existsSync(join(root, rel)) ? readFileSync(join(root, rel), 'utf8') : '';
  const after = change(before);
  if (after === before) throw new Error(`edit(${rel}) changed nothing — the fixture is stale`);
  write(root, rel, after);
}

export function track(root) {
  execFileSync('git', ['init', '-q', '.'], { cwd: root });
  execFileSync('git', ['add', '-A'], { cwd: root });
}

/** Exit code and both streams. Piped, so a passing case's `::error` lines cannot annotate CI. */
export function run(command, args, { cwd, env = {} } = {}) {
  const r = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...env },
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, out: `${r.stdout}${r.stderr}` };
}

/** `run`, without blocking, so a file's cases can spawn side by side. */
export function runAsync(command, args, { cwd, env = {} } = {}) {
  return new Promise((done) => {
    const child = spawn(command, args, { cwd, env: { ...process.env, ...env } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('close', (code) => done({ code, stdout, stderr, out: `${stdout}${stderr}` }));
  });
}
