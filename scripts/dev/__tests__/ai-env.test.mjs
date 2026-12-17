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
  'OPENROUTER_API_KEY',
];
const made = [];
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A data home, holding a stored key file when `stored` is given. */
function dataHome(stored) {
  const dir = mkdtempSync(join(tmpdir(), 'ai-env-'));
  made.push(dir);
  if (stored) {
    mkdirSync(join(dir, 'prequel'));
    writeFileSync(join(dir, 'prequel', 'ai-key.env'), stored);
  }
  return dir;
}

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
  it('uses an Anthropic key as it is', () => {
    const got = source({ XDG_DATA_HOME: dataHome(), ANTHROPIC_API_KEY: 'sk-ant' });
    expect(got).toEqual({ PREQUEL_AI_ROUTE: 'anthropic', ANTHROPIC_API_KEY: 'sk-ant' });
  });

  it("sends Claude Code to OpenRouter's Anthropic endpoint when only an OpenRouter key is given", () => {
    const got = source({ XDG_DATA_HOME: dataHome(), OPENROUTER_API_KEY: 'sk-or' });
    expect(got).toEqual({
      PREQUEL_AI_ROUTE: 'openrouter',
      ANTHROPIC_BASE_URL: 'https://openrouter.ai/api',
      ANTHROPIC_AUTH_TOKEN: 'sk-or',
      ANTHROPIC_API_KEY: '',
      OPENROUTER_API_KEY: 'sk-or',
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

  it('takes the key `ai:key` stored when the host gives none', () => {
    const got = source({ XDG_DATA_HOME: dataHome('OPENROUTER_API_KEY=sk-or-stored\n') });
    expect(got).toMatchObject({
      PREQUEL_AI_ROUTE: 'openrouter',
      ANTHROPIC_AUTH_TOKEN: 'sk-or-stored',
      OPENROUTER_API_KEY: 'sk-or-stored',
    });
  });

  it('lets a host key win over the stored one, whichever provider either is', () => {
    const got = source({
      XDG_DATA_HOME: dataHome('OPENROUTER_API_KEY=sk-or-stored\n'),
      ANTHROPIC_API_KEY: 'sk-ant-host',
    });
    expect(got).toEqual({ PREQUEL_AI_ROUTE: 'anthropic', ANTHROPIC_API_KEY: 'sk-ant-host' });
  });

  it('reads only the two key variables from the stored file', () => {
    const got = source({ XDG_DATA_HOME: dataHome('PATH=/evil\nANTHROPIC_AUTH_TOKEN=x\n') });
    expect(got).toEqual({});
  });

  it('sets nothing when there is no key, so a `claude` or `opencode` login applies', () => {
    expect(source({ XDG_DATA_HOME: dataHome() })).toEqual({});
  });

  it('obeys PREQUEL_AI=off, leaving a subscription login in charge despite a stored key', () => {
    const got = source({
      XDG_DATA_HOME: dataHome('OPENROUTER_API_KEY=sk-or\n'),
      PREQUEL_AI: 'off',
    });
    expect(got.PREQUEL_AI_ROUTE).toBeUndefined();
    expect(got.ANTHROPIC_BASE_URL).toBeUndefined();
  });

  it('obeys PREQUEL_AI=openrouter over an Anthropic key', () => {
    const got = source({
      XDG_DATA_HOME: dataHome(),
      PREQUEL_AI: 'openrouter',
      ANTHROPIC_API_KEY: 'a',
      OPENROUTER_API_KEY: 'o',
    });
    expect(got.PREQUEL_AI_ROUTE).toBe('openrouter');
    expect(got.ANTHROPIC_AUTH_TOKEN).toBe('o');
  });
});
