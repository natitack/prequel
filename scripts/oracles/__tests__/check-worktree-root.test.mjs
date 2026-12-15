/**
 * worktree-root:check's W1 against throwaway repositories. It holds the worktree root to
 * `permissions.additionalDirectories`, the one harness setting that carries it. Zed takes no
 * worktree setting from a project, so `.zed/settings.json` is not read.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ROOT = '~/.local/share/prequel/worktrees';
const roots = [];

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

/** A git repository holding the oracle, the shell helper it sources, and `files`. */
function run(files) {
  const root = mkdtempSync(join(tmpdir(), 'worktree-root-test-'));
  roots.push(root);
  for (const rel of ['scripts/oracles/check-worktree-root.mjs', 'scripts/lib/worktree.sh']) {
    mkdirSync(join(root, dirname(rel)), { recursive: true });
    copyFileSync(join(REPO, rel), join(root, rel));
  }
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(join(root, dirname(rel)), { recursive: true });
    writeFileSync(join(root, rel), body);
  }
  const git = (args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  git(['init', '-q']);
  git(['add', '-A']);
  const env = { ...process.env, PREQUEL_WORKTREE_ROOT: '', XDG_DATA_HOME: '' };
  return spawnSync(process.execPath, ['scripts/oracles/check-worktree-root.mjs'], {
    cwd: root,
    encoding: 'utf8',
    env,
  });
}

const claude = (dirs) => JSON.stringify({ permissions: { additionalDirectories: dirs } });

describe('worktree-root:check W1', () => {
  it('passes with the Claude Code grant and no .zed/settings.json at all', () => {
    const r = run({ '.claude/settings.json': claude([ROOT]) });
    expect(r.stderr + r.stdout).not.toMatch(/\[W1\]/);
    expect(r.status).toBe(0);
  });

  it('ignores a .zed/settings.json naming another worktree root', () => {
    const r = run({
      '.claude/settings.json': claude([ROOT]),
      '.zed/settings.json': JSON.stringify({ git: { worktree_directory: '/elsewhere' } }),
    });
    expect(r.stderr + r.stdout).not.toMatch(/\.zed/);
    expect(r.status).toBe(0);
  });

  it('fails W1 when the Claude Code grant is missing', () => {
    const r = run({ '.claude/settings.json': claude(['/tmp']) });
    expect(r.stderr + r.stdout).toMatch(
      /\[W1\] \.claude\/settings\.json permissions\.additionalDirectories/
    );
    expect(r.status).toBe(1);
  });
});
