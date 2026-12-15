import { afterAll, describe, expect, it } from 'vitest';
import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, fixtureTrees, run } from './oracle-fixture.mjs';

/**
 * `check-vulnerabilities.sh` asks `pnpm audit`, which is the network. A stub first on PATH
 * answers instead, with the audit JSON a case supplies, or nothing when the case is offline.
 * What is under test is the oracle's reading of it and its exit code.
 */
const ORACLE = join(REPO, 'scripts/oracles/check-vulnerabilities.sh');
const trees = fixtureTrees('vulnerabilities');
afterAll(trees.cleanup);

function stub(bin, name, lines) {
  writeFileSync(join(bin, name), ['#!/usr/bin/env bash', `BIN='${bin}'`, ...lines, ''].join('\n'));
  chmodSync(join(bin, name), 0o755);
}

function audit(vulnerabilities, { offline = false } = {}) {
  const bin = trees.tree();
  writeFileSync(join(bin, 'audit.json'), JSON.stringify({ metadata: { vulnerabilities } }));
  stub(bin, 'pnpm', [
    ...(offline ? ['exit 1'] : []),
    `case " $* " in *" --json "*) cat "$BIN/audit.json" ;;`,
    '  *) echo "lodash  Prototype Pollution  high" ;; esac',
  ]);
  return run('bash', [ORACLE], {
    env: { PATH: `${bin}:${process.env.PATH}`, AUDIT_BACKOFF_S: '0' },
  });
}

describe('check-vulnerabilities.sh', () => {
  it('accepts an audit with nothing high or critical', () => {
    const r = audit({ low: 3, moderate: 2, high: 0, critical: 0 });
    expect(r.code).toBe(0);
    expect(r.out).toContain('No high/critical vulnerabilities in production dependencies');
  });

  it('refuses high plus critical, naming the count and printing the report', () => {
    const r = audit({ high: 1, critical: 2 });
    expect(r.code).toBe(1);
    expect(r.out).toContain('Found 3 high/critical severity vulnerabilities');
    expect(r.out).toContain('lodash  Prototype Pollution  high');
  });

  it('says SKIPPED and exits 0 when the registry stays unreachable', () => {
    const r = audit({}, { offline: true });
    expect(r.code).toBe(0);
    expect(r.out).toContain('pnpm audit failed (attempt 2/3)');
    // A line of its own, which a report reads as skipped rather than clean.
    expect(r.out).toMatch(/^SKIPPED: pnpm audit — the npm registry was unreachable after 3/m);
  });
});
