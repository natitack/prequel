#!/usr/bin/env node
/**
 * Warns when a built package's `dist/` is older than its source: `@workers/*` resolve through
 * `dist`, so a branch switch leaves consumers on the previous build. Advisory: prints one line
 * when stale and always exits 0. Node builtins only. A heuristic over mtimes, not an oracle.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const TEST_FILE = /\.(test|spec|bench)\.[cm]?[jt]sx?$/;

function newestUnder(dir, skipTests) {
  let best = null;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    let found = null;
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || (skipTests && e.name === '__tests__')) continue;
      found = newestUnder(p, skipTests);
    } else if (e.isFile() && !(skipTests && TEST_FILE.test(e.name))) {
      found = { path: p, mtime: statSync(p).mtimeMs };
    }
    if (found && (best === null || found.mtime > best.mtime)) best = found;
  }
  return best;
}

export function staleBuiltPackages(root) {
  let packages;
  try {
    const topology = JSON.parse(
      readFileSync(join(root, 'config', 'product-topology.json'), 'utf8')
    );
    packages = topology.builtPackages ?? [];
  } catch {
    return [];
  }
  const stale = [];
  for (const { name, dir } of packages) {
    const pkgDir = join(root, 'packages', dir);
    const src = newestUnder(join(pkgDir, 'src'), true);
    if (src === null) continue;
    const dist = newestUnder(join(pkgDir, 'dist'), false);
    const rel = relative(root, pkgDir);
    if (dist === null) stale.push({ name, dir: rel, reason: 'missing', newest: null });
    else if (src.mtime > dist.mtime)
      stale.push({ name, dir: rel, reason: 'older', newest: relative(root, src.path) });
  }
  return stale;
}

export function describeStale(stale) {
  if (stale.length === 0) return '';
  const names = stale
    .map((p) => `${p.name} (${p.reason === 'missing' ? 'no dist' : `${p.newest} is newer`})`)
    .join(', ');
  return (
    `⚠ Built dist/ is older than its source: ${names}. Workers resolve @workers/* through ./dist, ` +
    'so tests and typecheck read the old build — a branch switch leaves exactly this. ' +
    'Run `pnpm run worktree:init`, which rebuilds them.'
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const text = describeStale(staleBuiltPackages(process.argv[2] ?? process.cwd()));
  if (text) console.log(text);
}
