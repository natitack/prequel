/**
 * check-install-scripts.mjs, driven on synthetic manifests and lockfiles and
 * spawned against the committed tree.
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from '../../lib/repo-root.mjs';
import { findings, lockedPackages } from '../check-install-scripts.mjs';

const ORACLE = join(REPO_ROOT, 'scripts', 'oracles', 'check-install-scripts.mjs');

const LOCK = [
  "lockfileVersion: '9.0'",
  'importers:',
  '  .:',
  '    devDependencies:',
  '      ghost:',
  '        specifier: ^1.0.0',
  'packages:',
  '  esbuild@0.27.3:',
  '    resolution: {integrity: sha512-x}',
  "  '@scope/native@1.2.3':",
  '    resolution: {integrity: sha512-y}',
  '  sharp@0.34.5:',
  'snapshots:',
  '  later@1.0.0: {}',
  '',
].join('\n');

const rules = (workspace, manifest = {}) => findings(workspace, LOCK, manifest).map((f) => f.rule);

describe('lockedPackages', () => {
  it('reads plain and scoped names from the packages section only', () => {
    expect([...lockedPackages(LOCK)]).toEqual(['esbuild', '@scope/native', 'sharp']);
  });

  it('reads the last document only: the one before it locks pnpm itself', () => {
    const own = ["lockfileVersion: '9.0'", 'packages:', '  pnpm@12.9.1:', '', '---', ''].join('\n');
    expect([...lockedPackages(`---\n${own}${LOCK}`)]).toEqual([
      'esbuild',
      '@scope/native',
      'sharp',
    ]);
  });
});

describe('findings', () => {
  it('I1: refuses a workspace file with no map, or a map whose values are not booleans', () => {
    expect(rules({})).toEqual(['I1']);
    expect(rules(null)).toEqual(['I1']);
    expect(rules({ allowBuilds: ['esbuild'] })).toEqual(['I1']);
    expect(rules({ allowBuilds: { esbuild: 'yes' } })).toEqual(['I1']);
  });

  it('accepts an empty map: nothing may build is a declaration', () => {
    expect(rules({ allowBuilds: {} })).toEqual([]);
  });

  it('I2: refuses an unsorted map, and prints the fix', () => {
    const unsorted = findings({ allowBuilds: { sharp: true, esbuild: true } }, LOCK, {});
    expect(unsorted.map((f) => f.rule)).toEqual(['I2']);
    expect(unsorted[0].message).toContain('esbuild, sharp');
  });

  it('I3: refuses a name the lockfile does not install, allowed or refused', () => {
    expect(rules({ allowBuilds: { esbuild: true, ghost: true } })).toEqual(['I3']);
    expect(rules({ allowBuilds: { later: false } })).toEqual(['I3']);
  });

  it('accepts a sorted map of installed packages, scoped and versioned keys included', () => {
    expect(
      rules({ allowBuilds: { '@scope/native@1.2.3': true, esbuild: true, sharp: false } })
    ).toEqual([]);
  });

  it('I4: refuses a `pnpm` block in package.json, which pnpm does not read', () => {
    expect(rules({ allowBuilds: {} }, { pnpm: { onlyBuiltDependencies: ['esbuild'] } })).toEqual([
      'I4',
    ]);
  });
});

describe('the oracle, spawned', () => {
  it('passes the committed tree and names what may build', () => {
    const r = spawnSync('node', [ORACLE], { cwd: REPO_ROOT, encoding: 'utf8' });
    expect(r.stdout).toMatch(/✅ install scripts: [1-9]\d* of \d{3,} locked package\(s\)/);
    expect(r.status).toBe(0);
  });
});
