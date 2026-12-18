import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { accessSync, constants, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Pins the dev container's $BROWSER and xdg-open: with no desktop to open, each URL is printed as a
 * terminal link, on the opener's own stderr or, when a CLI discards that, on the terminal of the
 * process that started it. It never fails, so the CLI's sign-in goes on.
 */

const REPO = join(process.cwd(), '..');
const SCRIPT = join(REPO, '.devcontainer', 'browser.sh');
const URL = 'https://github.com/login/device?code=ABCD-1234';
const LINK = `\u001b]8;;${URL}\u001b\\${URL}\u001b]8;;\u001b\\`;

let root;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'browser-sh-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

/** The test's own environment, less any $BROWSER the shell running it has. */
function env(extra = {}) {
  const result = { ...process.env };
  delete result.BROWSER;
  return { ...result, ...extra };
}

function open(args, extra = {}) {
  return spawnSync(SCRIPT, args, { encoding: 'utf8', env: env(extra), timeout: 10_000 });
}

describe('browser.sh', () => {
  it('prints the URL as a link on its stderr and exits 0', () => {
    const result = open([URL]);
    expect(result.status).toBe(0);
    expect(result.stderr).toContain(`Open in your browser (Ctrl+click): ${LINK}`);
  });

  it('prints a path that is not a URL as plain text', () => {
    const result = open(['/tmp/report.html']);
    expect(result.status).toBe(0);
    expect(result.stderr).toContain('(Ctrl+click): /tmp/report.html\n');
  });

  it('strips control characters, so a URL cannot drive the terminal', () => {
    const result = open([`https://example.com/\u001b[2J\u0007x`]);
    expect(result.stderr).toContain('https://example.com/[2Jx');
    expect(result.stderr).not.toContain('\u001b[2J');
  });

  it('reaches the terminal of the CLI that started it detached, with its output discarded', () => {
    // `script` gives the parent shell a real terminal; the opener runs in a new session, as a
    // CLI's detached child does, with every stream on /dev/null.
    const inner = `setsid -w ${SCRIPT} '${URL}' </dev/null >/dev/null 2>&1; echo done`;
    const result = spawnSync('script', ['-qec', inner, '/dev/null'], {
      encoding: 'utf8',
      env: env(),
      timeout: 10_000,
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`Open in your browser (Ctrl+click): ${LINK}`);
  });

  it("hands the URL to another $BROWSER, VS Code's helper, rather than printing it", () => {
    const record = join(root, 'record');
    const helper = join(root, 'helper.sh');
    writeFileSync(helper, `#!/usr/bin/env bash\nprintf '%s\\n' "$@" > '${record}'\n`, {
      mode: 0o755,
    });
    const result = open([URL], { BROWSER: helper });
    expect(result.status).toBe(0);
    expect(readFileSync(record, 'utf8')).toBe(`${URL}\n`);
    expect(result.stderr).toBe('');
  });

  it('prints the link when $BROWSER is this script, as the image sets it', () => {
    const result = open([URL], { BROWSER: SCRIPT });
    expect(result.stderr).toContain(LINK);
  });
});

describe('the image', () => {
  it('installs this executable script as both $BROWSER and xdg-open at a workspace-independent path', () => {
    const dockerfile = readFileSync(join(REPO, '.devcontainer', 'Dockerfile'), 'utf8');
    const inContainer = '/usr/local/bin/prequel-browser';
    expect(dockerfile).toContain(`COPY --chmod=0755 browser.sh ${inContainer}`);
    expect(dockerfile).toContain(`ENV BROWSER=${inContainer}`);
    expect(dockerfile).toContain(`ln -s ${inContainer} /usr/local/bin/xdg-open`);
    expect(() => accessSync(SCRIPT, constants.X_OK)).not.toThrow();
  });
});
