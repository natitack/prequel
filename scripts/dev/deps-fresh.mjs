#!/usr/bin/env node
/**
 * `node scripts/dev/deps-fresh.mjs [<repo root>]` exits 1, naming the fix, when the installed
 * dependencies differ from pnpm-lock.yaml. pnpm copies the lockfile's last document to
 * node_modules/.pnpm/lock.yaml, so comparing the two catches a pull that brought new dependencies.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Null when the install matches the lockfile, else the sentence to print. */
export function staleDependencies(root, read = (p) => readFileSync(p, 'utf8')) {
  let wanted;
  let installed;
  try {
    wanted = read(join(root, 'pnpm-lock.yaml'));
  } catch {
    return null;
  }
  try {
    installed = read(join(root, 'node_modules', '.pnpm', 'lock.yaml'));
  } catch {
    return 'No dependencies are installed here. Run `pnpm install`, then start the stack again.';
  }
  return wanted.split(/^---\n/m).at(-1) === installed
    ? null
    : 'pnpm-lock.yaml has changed since the last install (a pull brought new dependencies). Run `pnpm install`, then start the stack again.';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problem = staleDependencies(process.argv[2] ?? process.cwd());
  if (problem) {
    console.error(`✗ ${problem}`);
    process.exitCode = 1;
  }
}
