import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

/**
 * Pins the exit contract of `scripts/dev/worktree-new.sh`: when `worktree-init.sh` exits non-zero,
 * worktree-new.sh exits with that code, and still prints the directory and names the problem.
 * Hermetic: a stub `git` plants a stub init at the destination, and `PREQUEL_WORKTREE_ROOT`
 * keeps the destination inside the fixture root, away from the real worktree census.
 */

const REPO = join(process.cwd(), '..');
const SCRIPT = join(REPO, 'scripts', 'dev', 'worktree-new.sh');
const fixtureRoot = mkdtempSync(join(tmpdir(), 'wtnewexit-'));
const fakeBin = join(fixtureRoot, 'fakebin');
const workRoot = join(fixtureRoot, 'worktrees');
const initStubDir = join(fixtureRoot, 'inits');
mkdirSync(fakeBin, { recursive: true });
mkdirSync(workRoot, { recursive: true });
mkdirSync(initStubDir, { recursive: true });

// The stub git answers nothing, so the tree is named for the directory this runs in.
const HERE = basename(process.cwd());
const dest = (slug) => join(workRoot, HERE, slug, HERE);

function writeExec(path, body) {
  writeFileSync(path, body, { mode: 0o755 });
  return path;
}

const INIT_OK = writeExec(join(initStubDir, 'init-0.sh'), '#!/bin/sh\nexit 0\n');
const INIT_3 = writeExec(join(initStubDir, 'init-3.sh'), '#!/bin/sh\nexit 3\n');

// Stub git: `worktree add` creates the destination and plants the selected stub init.
writeExec(
  join(fakeBin, 'git'),
  `#!/bin/sh
# Leading \`-c name=value\` pairs are git's own, not the subcommand.
while [ "$1" = "-c" ]; do shift 2; done
case "$1 $2" in
  "worktree add")
    shift 2                       # skip worktree + add
    dest=""
    prev=""
    for a in "$@"; do
      if [ "$prev" = "-b" ]; then prev=""; continue; fi
      case "$a" in -*) [ "$a" = "-b" ] && prev="-b"; continue ;; esac
      dest="$a"
      break
    done
    mkdir -p "$dest/scripts/dev"
    cp "\${WTNEW_INIT_STUB:?}" "$dest/scripts/dev/worktree-init.sh"
    exit 0 ;;
  list) exit 0 ;;
  prune) exit 0 ;;
  fetch) exit 0 ;;
  show-ref) exit 1 ;;
  rev-parse) exit 0 ;;
  *) exit 0 ;;
esac
`
);
writeExec(join(fakeBin, 'pnpm'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });

function runNew(initStub, slug) {
  const env = {
    ...process.env,
    PATH: `${fakeBin}:${process.env.PATH ?? ''}`,
    PREQUEL_WORKTREE_ROOT: workRoot,
    // The sweep reads the real process table and the real cache; not from a test.
    PREQUEL_WORKTREE_SWEEP: '0',
    // The stage timings land here, never in the real cache.
    XDG_CACHE_HOME: join(fixtureRoot, 'cache'),
    WTNEW_INIT_STUB: initStub,
  };
  const r = spawnSync('bash', [SCRIPT, slug], { encoding: 'utf8', env });
  return { stdout: r.stdout ?? '', stderr: r.stderr ?? '', code: r.status ?? 1 };
}

afterAll(() => {
  rmSync(fixtureRoot, { recursive: true, force: true });
});

describe('worktree-new provisioning exit contract', () => {
  it('exits 0 and prints the destination when provisioning succeeds', () => {
    const r = runNew(INIT_OK, 'happy');
    expect(r.code).toBe(0);
    expect(r.stdout).toContain(dest('happy'));
  });

  it('exits with the init code and names the provisioning problem when init fails', () => {
    const r = runNew(INIT_3, 'broken');
    expect(r.code).toBe(3);
    expect(r.stdout + r.stderr).toContain(dest('broken'));
    expect(r.stdout + r.stderr).toMatch(/provision/i);
  });
});
