import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { REPO_ROOT as ROOT } from '../../lib/repo-root.mjs';

/**
 * The secret scan: the pre-commit hook and ci.yml's static analysis both run gitleaks with
 * `.gitleaks.toml`. The keys here are built at run time, so this file holds nothing it would find.
 */
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const arg = (name) =>
  new RegExp(`^ARG ${name}=(\\S+)$`, 'm').exec(read('.devcontainer/Dockerfile'))?.[1];
const input = (name) =>
  new RegExp(`^  ${name}:\\n(?:    .*\\n)*?    default: '([^']+)'$`, 'm').exec(
    read('.github/actions/setup-gitleaks/action.yml')
  )?.[1];

describe('the gitleaks pin', () => {
  it('is one version and checksum, in CI’s action and in the dev container the hook runs in', () => {
    expect(input('version')).toMatch(/^\d+\.\d+\.\d+$/);
    expect(input('sha256')).toMatch(/^[0-9a-f]{64}$/);
    expect(arg('GITLEAKS_VERSION')).toBe(input('version'));
    expect(arg('GITLEAKS_SHA256')).toBe(input('sha256'));
    expect(arg('GITLEAKS_SHA256_ARM64')).toMatch(/^[0-9a-f]{64}$/);
  });
});

const installed = spawnSync('gitleaks', ['version'], { encoding: 'utf8' }).status === 0;
const made = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

/** gitleaks over a tree holding `files`, with this repository's config: exit code and findings. */
function scan(files) {
  const dir = mkdtempSync(join(tmpdir(), 'gitleaks-'));
  made.push(dir);
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  const report = join(dir, '.report.json');
  const r = spawnSync(
    'gitleaks',
    [
      'dir',
      dir,
      '--config',
      join(ROOT, '.gitleaks.toml'),
      '--no-banner',
      '--redact',
      '-f',
      'json',
      '-r',
      report,
    ],
    { encoding: 'utf8' }
  );
  return { code: r.status, findings: JSON.parse(readFileSync(report, 'utf8')) };
}

// gitleaks is in the dev container from its pin on, and in CI from setup-gitleaks.
describe.skipIf(!installed)('the scan, with this repository’s config', () => {
  const pat = `ghp_${'A1b2C3d4E5'.repeat(4).slice(0, 36)}`;

  it('finds a GitHub token in an ordinary file', () => {
    const { code, findings } = scan({
      'workers/demo/src/config.ts': `export const token = '${pat}';\n`,
    });
    expect(code).toBe(1);
    expect(findings.map((f) => f.RuleID)).toContain('github-pat');
  });

  it('passes an allowlisted made-up value, and still finds a real one beside it', () => {
    const fixture = 'scripts/lib/__tests__/agent-grants.test.mjs';
    expect(scan({ [fixture]: "redact('token=ghp_abcdefgh12345678')\n" }).code).toBe(0);
    const { code, findings } = scan({ [fixture]: `const leaked = '${pat}';\n` });
    expect(code).toBe(1);
    expect(findings).toHaveLength(1);
  });

  it('passes the tracked tree as it is', () => {
    const tree = mkdtempSync(join(tmpdir(), 'gitleaks-tree-'));
    made.push(tree);
    execFileSync('bash', ['-c', `git -C '${ROOT}' archive HEAD | tar -x -C '${tree}'`]);
    const r = spawnSync(
      'gitleaks',
      ['dir', tree, '--config', join(ROOT, '.gitleaks.toml'), '--no-banner', '--redact'],
      {
        encoding: 'utf8',
      }
    );
    expect(r.status).toBe(0);
  });
});
