import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SCRIPT = join(import.meta.dirname, '..', 'ai-env.sh');
const VARS = [
  'PREQUEL_AI_ROUTE',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'ANTHROPIC_BASE_URL',
  'ANTHROPIC_CUSTOM_HEADERS',
  'CF_AIG_TOKEN',
];
const made = [];
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A data home, holding a gateway file when `gateway` is given. */
function dataHome(gateway) {
  const dir = mkdtempSync(join(tmpdir(), 'ai-env-'));
  made.push(dir);
  if (gateway) {
    mkdirSync(join(dir, 'prequel'));
    writeFileSync(join(dir, 'prequel', 'ai-gateway.env'), gateway);
  }
  return dir;
}

const GATEWAY =
  'PREQUEL_AIG_ACCOUNT_ID=acc123\nPREQUEL_AIG_GATEWAY_ID=prequel\nPREQUEL_AIG_TOKEN=tok456\n';

/** The AI variables a shell has after sourcing ai-env.sh with `env`; unset ones are absent. */
function source(env) {
  const print = VARS.map((v) => `[ -n "\${${v}+x}" ] && printf '%s=%s\\n' ${v} "$${v}"`).join('; ');
  const r = spawnSync('bash', ['--norc', '--noprofile', '-c', `. "${SCRIPT}"; ${print}; true`], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: '/nonexistent', ...env },
  });
  expect(r.status, r.stderr).toBe(0);
  return Object.fromEntries(
    r.stdout
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((l) => l.split(/=(.*)/s, 2))
  );
}

describe('ai-env.sh picks one route for Claude Code and OpenCode', () => {
  it('routes through the Cloudflare AI Gateway when it is set up and no key is given', () => {
    const got = source({ XDG_DATA_HOME: dataHome(GATEWAY) });
    expect(got).toEqual({
      PREQUEL_AI_ROUTE: 'gateway',
      ANTHROPIC_BASE_URL: 'https://gateway.ai.cloudflare.com/v1/acc123/prequel/anthropic',
      ANTHROPIC_API_KEY: 'tok456',
      ANTHROPIC_CUSTOM_HEADERS: 'cf-aig-authorization: Bearer tok456',
      CF_AIG_TOKEN: 'tok456',
    });
  });

  it('lets an Anthropic key win over the gateway, and leaves the key untouched', () => {
    const got = source({ XDG_DATA_HOME: dataHome(GATEWAY), ANTHROPIC_API_KEY: 'sk-ant' });
    expect(got.PREQUEL_AI_ROUTE).toBe('anthropic');
    expect(got.ANTHROPIC_API_KEY).toBe('sk-ant');
    expect(got.ANTHROPIC_BASE_URL).toBeUndefined();
    expect(got.ANTHROPIC_CUSTOM_HEADERS).toBeUndefined();
  });

  it("keeps the gateway token for OpenCode's gateway header whichever route wins", () => {
    const got = source({ XDG_DATA_HOME: dataHome(GATEWAY), ANTHROPIC_API_KEY: 'sk-ant' });
    expect(got.CF_AIG_TOKEN).toBe('tok456');
  });

  it("sends Claude Code to OpenRouter's Anthropic endpoint when only an OpenRouter key is given", () => {
    const got = source({ XDG_DATA_HOME: dataHome(GATEWAY), OPENROUTER_API_KEY: 'sk-or' });
    expect(got).toMatchObject({
      PREQUEL_AI_ROUTE: 'openrouter',
      ANTHROPIC_BASE_URL: 'https://openrouter.ai/api',
      ANTHROPIC_AUTH_TOKEN: 'sk-or',
      ANTHROPIC_API_KEY: '',
    });
  });

  it('prefers an Anthropic key to an OpenRouter one', () => {
    const got = source({
      XDG_DATA_HOME: dataHome(),
      ANTHROPIC_API_KEY: 'a',
      OPENROUTER_API_KEY: 'o',
    });
    expect(got.PREQUEL_AI_ROUTE).toBe('anthropic');
    expect(got.ANTHROPIC_BASE_URL).toBeUndefined();
  });

  it('sets nothing when there is no key and no gateway, so a `claude` or `opencode` login applies', () => {
    expect(source({ XDG_DATA_HOME: dataHome() })).toEqual({});
  });

  it('obeys PREQUEL_AI=off, leaving a subscription login in charge despite a gateway', () => {
    const got = source({ XDG_DATA_HOME: dataHome(GATEWAY), PREQUEL_AI: 'off' });
    expect(got).toEqual({});
  });

  it('obeys PREQUEL_AI=gateway over a key', () => {
    const got = source({
      XDG_DATA_HOME: dataHome(GATEWAY),
      PREQUEL_AI: 'gateway',
      ANTHROPIC_API_KEY: 'sk-ant',
    });
    expect(got.PREQUEL_AI_ROUTE).toBe('gateway');
    expect(got.ANTHROPIC_API_KEY).toBe('tok456');
  });

  it('ignores a gateway file missing a field, and lines that are not its own', () => {
    const partial = 'PREQUEL_AIG_ACCOUNT_ID=acc\nPREQUEL_AIG_TOKEN=t\nPATH=/evil\n';
    const got = source({ XDG_DATA_HOME: dataHome(partial) });
    expect(got).toEqual({});
  });
});
