import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import {
  accessSync,
  chmodSync,
  constants,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DEV = join(import.meta.dirname, '..');
const REPO = join(DEV, '..', '..');
const SCRIPT = join(DEV, 'agent-acp.sh');
const WRAPPER = join(REPO, '.devcontainer', 'agent-acp-wrapper.sh');
const made = [];
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A machine whose `opencode` prints its arguments and the route it was started with. */
function machine({ stored = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'agent-acp-'));
  made.push(dir);
  mkdirSync(join(dir, 'bin'));
  const fake = join(dir, 'bin', 'opencode');
  writeFileSync(
    fake,
    '#!/usr/bin/env bash\necho "args=$* route=${PREQUEL_AI_ROUTE:-none} or=${OPENROUTER_API_KEY:-}"\n'
  );
  chmodSync(fake, 0o755);
  if (stored) {
    mkdirSync(join(dir, 'config', 'prequel'), { recursive: true });
    writeFileSync(join(dir, 'config', 'prequel', 'ai-key.env'), 'OPENROUTER_API_KEY=t\n');
  }
  return {
    PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
    HOME: dir,
    XDG_CONFIG_HOME: join(dir, 'config'),
    XDG_DATA_HOME: join(dir, 'data'),
  };
}

const start = (args, env) => spawnSync('bash', [SCRIPT, ...args], { encoding: 'utf8', env });

describe('agent-acp.sh, which Zed starts for an agent thread', () => {
  it("starts OpenCode's ACP server on the route a shell would take", () => {
    const r = start(['opencode'], machine());
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trim()).toBe('args=acp route=openrouter or=t');
  });

  it('lets a key of your own win, as a shell does', () => {
    const r = start(['opencode'], { ...machine(), ANTHROPIC_API_KEY: 'sk' });
    expect(r.stdout).toContain('route=anthropic');
  });

  it('starts a harness the stored file scopes on its own route, not the host key', () => {
    const env = machine();
    writeFileSync(
      join(env.XDG_CONFIG_HOME, 'prequel', 'ai-key.env'),
      'opencode:OPENROUTER_API_KEY=own\n'
    );
    const r = start(['opencode'], { ...env, ANTHROPIC_API_KEY: 'sk' });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trim()).toBe('args=acp route=openrouter or=own');
  });

  it('treats an empty key as no key, as bash-env.sh does', () => {
    const r = start(['opencode'], { ...machine(), ANTHROPIC_API_KEY: '' });
    expect(r.stdout).toContain('route=openrouter');
  });

  it('finds the Claude adapter the workspace pins', () => {
    expect(existsSync(join(DEV, '..', '..', 'node_modules', '.bin', 'claude-agent-acp'))).toBe(
      true
    );
  });

  it('refuses an agent it does not know', () => {
    const r = start(['nope'], machine());
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/claude\|opencode/);
  });

  it('is reached through the workspace-independent wrapper installed in the image', () => {
    const dockerfile = readFileSync(join(REPO, '.devcontainer', 'Dockerfile'), 'utf8');
    expect(dockerfile).toContain(
      'COPY --chmod=0755 agent-acp-wrapper.sh /usr/local/bin/prequel-agent-acp'
    );
    expect(() => accessSync(WRAPPER, constants.X_OK)).not.toThrow();
    const r = spawnSync('bash', [WRAPPER, 'opencode'], {
      cwd: REPO,
      encoding: 'utf8',
      env: machine(),
    });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trim()).toBe('args=acp route=openrouter or=t');
  });
});
