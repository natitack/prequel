#!/usr/bin/env node
/**
 * Which dependencies may run install scripts: rules I1-I4, in docs/oracles.md#install-scripts.
 * pnpm fails an install on a script with no `allowBuilds` entry; `false` records a refusal.
 */
import { readFileSync } from 'node:fs';

import { parse } from 'yaml';

/** The names of every package the lockfile's `packages:` section installs. */
export function lockedPackages(lockfile) {
  const names = new Set();
  let inPackages = false;
  // The last document is the tree's; the one before it locks pnpm itself.
  const tree = String(lockfile ?? '')
    .split(/^---\n/m)
    .at(-1);
  for (const line of tree.split('\n')) {
    if (/^\S/.test(line)) inPackages = line.startsWith('packages:');
    if (!inPackages) continue;
    const m = /^ {2}'?((?:@[^/@\s]+\/)?[^/@\s']+)@/.exec(line);
    if (m) names.add(m[1]);
  }
  return names;
}

/** The package an `allowBuilds` key names: `esbuild`, `nx@21.6.4 || 21.6.5`, `@scope/native@1`. */
const nameOf = (key) => /^(@?[^@]+)/.exec(key)[1];

/** Findings for one workspace file, lockfile and root manifest, as `{ rule, message }`. */
export function findings(workspace, lockfile, manifest) {
  const map = workspace?.allowBuilds;
  if (
    !map ||
    typeof map !== 'object' ||
    Array.isArray(map) ||
    Object.values(map).some((v) => typeof v !== 'boolean')
  )
    return [
      {
        rule: 'I1',
        message:
          'pnpm-workspace.yaml has no `allowBuilds` map of package name to true/false, so nothing says which dependencies may run a build on install. Declare it, naming only the packages that need one (`{}` when none does).',
      },
    ];
  const out = [];
  const keys = Object.keys(map);
  const sorted = [...keys].sort();
  if (sorted.join('\n') !== keys.join('\n'))
    out.push({
      rule: 'I2',
      message: `\`allowBuilds\` is not sorted. Write its keys in this order: ${sorted.join(', ')}`,
    });
  const locked = lockedPackages(lockfile);
  for (const key of sorted)
    if (!locked.has(nameOf(key)))
      out.push({
        rule: 'I3',
        message: `\`${key}\` is in \`allowBuilds\` but pnpm-lock.yaml installs no such package. Remove it: a permission nothing uses is the one a typo-squat inherits.`,
      });
  if (manifest?.pnpm !== undefined)
    out.push({
      rule: 'I4',
      message:
        'package.json has a `pnpm` block, which pnpm does not read. Move its settings to pnpm-workspace.yaml and delete the block.',
    });
  return out;
}

/** The names `allowBuilds` lets build. */
const allowed = (workspace) =>
  Object.entries(workspace.allowBuilds)
    .filter(([, on]) => on)
    .map(([key]) => key);

function main() {
  let manifest;
  let workspace;
  let lockfile;
  try {
    manifest = JSON.parse(readFileSync('package.json', 'utf8'));
    workspace = parse(readFileSync('pnpm-workspace.yaml', 'utf8'));
    lockfile = readFileSync('pnpm-lock.yaml', 'utf8');
  } catch (e) {
    console.error(
      `❌ install scripts: cannot read package.json, pnpm-workspace.yaml or pnpm-lock.yaml — ${e.message}`
    );
    process.exit(1);
  }
  const found = findings(workspace, lockfile, manifest);
  if (found.length) {
    for (const f of found)
      console.error(`::error file=pnpm-workspace.yaml::[${f.rule}] ${f.message}`);
    console.error(`\n❌ install scripts: ${found.length} finding(s).`);
    process.exit(1);
  }
  const list = allowed(workspace);
  console.log(
    `✅ install scripts: ${list.length} of ${lockedPackages(lockfile).size} locked package(s) may run a build on install — ${list.join(', ') || 'none'}.`
  );
}

if (import.meta.url === `file://${process.argv[1]}`) main();
