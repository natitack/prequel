import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DEV = join(import.meta.dirname, '..');
const SCRIPT = join(DEV, 'agent-acp.sh');
const made = [];
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A machine whose `opencode` prints its arguments and the route it was started with. */
function machine({ gateway = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'agent-acp-'));
  made.push(dir);
  mkdirSync(join(dir, 'bin'));
  const fake = join(dir, 'bin', 'opencode');
  writeFileSync(
    fake,
    '#!/usr/bin/env bash\necho "args=$* route=${PREQUEL_AI_ROUTE:-none} aig=${CF_AIG_TOKEN:-}"\n'
  );
  chmodSync(fake, 0o755);
  if (gateway) {
    mkdirSync(join(dir, 'data', 'prequel'), { recursive: true });
    writeFileSync(
      join(dir, 'data', 'prequel', 'ai-gateway.env'),
      'PREQUEL_AIG_ACCOUNT_ID=a\nPREQUEL_AIG_GATEWAY_ID=g\nPREQUEL_AIG_TOKEN=t\n'
    );
  }
  return {
    PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
    HOME: dir,
    XDG_DATA_HOME: join(dir, 'data'),
  };
}

const start = (args, env) => spawnSync('bash', [SCRIPT, ...args], { encoding: 'utf8', env });

describe('agent-acp.sh, which Zed starts for an agent thread', () => {
  it("starts OpenCode's ACP server on the route a shell would take", () => {
    const r = start(['opencode'], machine());
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trim()).toBe('args=acp route=gateway aig=t');
  });

  it('lets a key of your own win, as a shell does', () => {
    const r = start(['opencode'], { ...machine(), ANTHROPIC_API_KEY: 'sk' });
    expect(r.stdout).toContain('route=anthropic');
  });

  it('treats an empty key as no key, as bash-env.sh does', () => {
    const r = start(['opencode'], { ...machine(), ANTHROPIC_API_KEY: '' });
    expect(r.stdout).toContain('route=gateway');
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
});
