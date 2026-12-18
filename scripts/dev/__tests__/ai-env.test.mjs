import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SCRIPT = join(import.meta.dirname, '..', 'ai-env.sh');
const BASH_ENV = join(import.meta.dirname, '..', '..', '..', '.devcontainer', 'bash-env.sh');
const VARS = [
  'PREQUEL_AI_ROUTE',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'ANTHROPIC_BASE_URL',
  'OPENROUTER_API_KEY',
];
const made = [];
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A config home, holding a stored key file when `stored` is given. */
function configHome(stored) {
  const dir = mkdtempSync(join(tmpdir(), 'ai-env-'));
  made.push(dir);
  if (stored) {
    mkdirSync(join(dir, 'prequel'));
    writeFileSync(join(dir, 'prequel', 'ai-key.env'), stored);
  }
  return dir;
}

/** The AI variables set after sourcing ai-env.sh and running `after`; unset ones are absent. */
function source(env, after = ':') {
  const print = VARS.map((v) => `[ -n "\${${v}+x}" ] && printf '%s=%s\\n' ${v} "$${v}"`).join('; ');
  const r = spawnSync(
    'bash',
    ['--norc', '--noprofile', '-c', `. "${SCRIPT}"; ${after}; ${print}; true`],
    {
      encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: '/nonexistent', ...env },
    }
  );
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
    const got = source({ XDG_CONFIG_HOME: configHome(), ANTHROPIC_API_KEY: 'sk-ant' });
    expect(got).toEqual({ PREQUEL_AI_ROUTE: 'anthropic', ANTHROPIC_API_KEY: 'sk-ant' });
  });

  it("sends Claude Code to OpenRouter's Anthropic endpoint when only an OpenRouter key is given", () => {
    const got = source({ XDG_CONFIG_HOME: configHome(), OPENROUTER_API_KEY: 'sk-or' });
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
      XDG_CONFIG_HOME: configHome(),
      ANTHROPIC_API_KEY: 'a',
      OPENROUTER_API_KEY: 'o',
    });
    expect(got.PREQUEL_AI_ROUTE).toBe('anthropic');
    expect(got.ANTHROPIC_BASE_URL).toBeUndefined();
  });

  it('takes the key `ai:key` stored when the host gives none', () => {
    const got = source({ XDG_CONFIG_HOME: configHome('OPENROUTER_API_KEY=sk-or-stored\n') });
    expect(got).toMatchObject({
      PREQUEL_AI_ROUTE: 'openrouter',
      ANTHROPIC_AUTH_TOKEN: 'sk-or-stored',
      OPENROUTER_API_KEY: 'sk-or-stored',
    });
  });

  it('falls back to a legacy key file in XDG_DATA_HOME when XDG_CONFIG_HOME has none', () => {
    const got = source({
      XDG_CONFIG_HOME: configHome(),
      XDG_DATA_HOME: configHome('OPENROUTER_API_KEY=sk-or-legacy\n'),
    });
    expect(got).toMatchObject({
      PREQUEL_AI_ROUTE: 'openrouter',
      OPENROUTER_API_KEY: 'sk-or-legacy',
    });
  });

  it('lets a host key win over the stored one, whichever provider either is', () => {
    const got = source({
      XDG_CONFIG_HOME: configHome('OPENROUTER_API_KEY=sk-or-stored\n'),
      ANTHROPIC_API_KEY: 'sk-ant-host',
    });
    expect(got).toEqual({ PREQUEL_AI_ROUTE: 'anthropic', ANTHROPIC_API_KEY: 'sk-ant-host' });
  });

  it('reads only the two key variables from the stored file', () => {
    const got = source({ XDG_CONFIG_HOME: configHome('PATH=/evil\nANTHROPIC_AUTH_TOKEN=x\n') });
    expect(got).toEqual({});
  });

  it('sets nothing when there is no key, so a `claude` or `opencode` login applies', () => {
    expect(source({ XDG_CONFIG_HOME: configHome() })).toEqual({});
  });

  it('obeys PREQUEL_AI=off, leaving a subscription login in charge despite a stored key', () => {
    const got = source({
      XDG_CONFIG_HOME: configHome('OPENROUTER_API_KEY=sk-or\n'),
      PREQUEL_AI: 'off',
    });
    expect(got.PREQUEL_AI_ROUTE).toBeUndefined();
    expect(got.ANTHROPIC_BASE_URL).toBeUndefined();
  });

  it('obeys PREQUEL_AI=openrouter over an Anthropic key', () => {
    const got = source({
      XDG_CONFIG_HOME: configHome(),
      PREQUEL_AI: 'openrouter',
      ANTHROPIC_API_KEY: 'a',
      OPENROUTER_API_KEY: 'o',
    });
    expect(got.PREQUEL_AI_ROUTE).toBe('openrouter');
    expect(got.ANTHROPIC_AUTH_TOKEN).toBe('o');
  });
});

describe('ai-env.sh gives one harness a route of its own', () => {
  const apply = (harness) => `prequel_ai_apply ${harness}`;

  it('sends OpenCode to its own OpenRouter key while Claude Code keeps the host Anthropic key', () => {
    const env = {
      XDG_CONFIG_HOME: configHome('opencode:OPENROUTER_API_KEY=sk-or-own\n'),
      ANTHROPIC_API_KEY: 'sk-ant-host',
    };
    expect(source(env)).toEqual({
      PREQUEL_AI_ROUTE: 'anthropic',
      ANTHROPIC_API_KEY: 'sk-ant-host',
    });
    expect(source(env, apply('claude'))).toEqual({
      PREQUEL_AI_ROUTE: 'anthropic',
      ANTHROPIC_API_KEY: 'sk-ant-host',
    });
    expect(source(env, apply('opencode'))).toEqual({
      PREQUEL_AI_ROUTE: 'openrouter',
      OPENROUTER_API_KEY: 'sk-or-own',
    });
  });

  it('gives each harness its own key on the same provider', () => {
    const env = {
      XDG_CONFIG_HOME: configHome('claude:ANTHROPIC_API_KEY=k1\nopencode:ANTHROPIC_API_KEY=k2\n'),
    };
    expect(source(env)).toEqual({});
    expect(source(env, apply('claude'))).toEqual({
      PREQUEL_AI_ROUTE: 'anthropic',
      ANTHROPIC_API_KEY: 'k1',
    });
    expect(source(env, apply('opencode'))).toEqual({
      PREQUEL_AI_ROUTE: 'anthropic',
      ANTHROPIC_API_KEY: 'k2',
    });
  });

  it("prefers a harness's own key to a host key", () => {
    const env = {
      XDG_CONFIG_HOME: configHome('claude:ANTHROPIC_API_KEY=own\n'),
      ANTHROPIC_API_KEY: 'host',
      OPENROUTER_API_KEY: 'host-or',
    };
    expect(source(env, apply('claude'))).toEqual({
      PREQUEL_AI_ROUTE: 'anthropic',
      ANTHROPIC_API_KEY: 'own',
    });
  });

  it("gives Claude Code OpenRouter's Anthropic endpoint, and OpenCode only the key", () => {
    const env = {
      XDG_CONFIG_HOME: configHome('claude:OPENROUTER_API_KEY=o1\nopencode:OPENROUTER_API_KEY=o2\n'),
      ANTHROPIC_API_KEY: 'host',
    };
    expect(source(env, apply('claude'))).toEqual({
      PREQUEL_AI_ROUTE: 'openrouter',
      ANTHROPIC_BASE_URL: 'https://openrouter.ai/api',
      ANTHROPIC_AUTH_TOKEN: 'o1',
      ANTHROPIC_API_KEY: '',
      OPENROUTER_API_KEY: 'o1',
    });
    expect(source(env, apply('opencode'))).toEqual({
      PREQUEL_AI_ROUTE: 'openrouter',
      OPENROUTER_API_KEY: 'o2',
    });
  });

  it('leaves one harness on its subscription login despite a key, and the other on the key', () => {
    const env = {
      XDG_CONFIG_HOME: configHome('claude:PREQUEL_AI=off\n'),
      ANTHROPIC_API_KEY: 'host',
    };
    expect(source(env, apply('claude'))).toEqual({});
    expect(source(env, apply('opencode'))).toEqual({
      PREQUEL_AI_ROUTE: 'anthropic',
      ANTHROPIC_API_KEY: 'host',
    });
  });

  it('obeys PREQUEL_AI_<HARNESS> when the file names none', () => {
    const env = {
      XDG_CONFIG_HOME: configHome(),
      PREQUEL_AI_OPENCODE: 'off',
      ANTHROPIC_API_KEY: 'host',
    };
    expect(source(env, apply('opencode'))).toEqual({});
    expect(source(env, apply('claude')).PREQUEL_AI_ROUTE).toBe('anthropic');
  });

  it('treats a harness with no entry of its own as the shell-wide route', () => {
    const env = { XDG_CONFIG_HOME: configHome('OPENROUTER_API_KEY=o\n') };
    expect(source(env, apply('claude'))).toEqual(source(env));
  });

  it('ignores scoped lines for an unknown harness or variable', () => {
    const env = {
      XDG_CONFIG_HOME: configHome(
        'evil:ANTHROPIC_API_KEY=x\nclaude:PATH=/evil\nclaude:ANTHROPIC_AUTH_TOKEN=y\n'
      ),
    };
    expect(source(env, apply('claude'))).toEqual({});
  });

  describe('in a shell', () => {
    /** A machine whose `claude` and `opencode` print the route they were started with. */
    function machine(stored) {
      const dir = mkdtempSync(join(tmpdir(), 'ai-env-bin-'));
      made.push(dir);
      mkdirSync(join(dir, 'bin'));
      for (const name of ['claude', 'opencode']) {
        const fake = join(dir, 'bin', name);
        writeFileSync(
          fake,
          `#!/usr/bin/env bash\necho "${name} args=$* route=\${PREQUEL_AI_ROUTE:-none} ant=\${ANTHROPIC_API_KEY:-} or=\${OPENROUTER_API_KEY:-}"\n`
        );
        chmodSync(fake, 0o755);
      }
      return {
        PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
        HOME: '/nonexistent',
        XDG_CONFIG_HOME: configHome(stored),
      };
    }
    const shell = (script, env) =>
      spawnSync('bash', ['--norc', '--noprofile', '-c', `. "${SCRIPT}"; ${script}`], {
        encoding: 'utf8',
        env,
      });

    it('starts each harness on its own route and passes its arguments through', () => {
      const env = {
        ...machine('opencode:OPENROUTER_API_KEY=o\n'),
        ANTHROPIC_API_KEY: 'host',
      };
      const r = shell('opencode run hi; claude -p hi', env);
      expect(r.stdout.trim().split('\n')).toEqual([
        'opencode args=run hi route=openrouter ant= or=o',
        'claude args=-p hi route=anthropic ant=host or=',
      ]);
    });

    it('defines a wrapper only for a harness with a route of its own', () => {
      const env = machine('opencode:OPENROUTER_API_KEY=o\n');
      const r = shell('type -t claude; type -t opencode', env);
      expect(r.stdout.trim().split('\n')).toEqual(['file', 'function']);
    });

    it('lets a child shell take the route the key file names now, not the one it inherits', () => {
      // The parent loaded bash-env.sh: the child inherits _PREQUEL_ENV_LOADED but no function.
      const env = { ...machine('OPENROUTER_API_KEY=sk-or\n'), _PREQUEL_ENV_LOADED: '1' };
      const file = join(env.XDG_CONFIG_HOME, 'prequel', 'ai-key.env');
      const r = shell(
        `echo parent=$PREQUEL_AI_ROUTE; echo claude:PREQUEL_AI=off >>"${file}"; ` +
          `bash --norc --noprofile -c '. "${BASH_ENV}"; type -t claude; claude; echo "base=\${ANTHROPIC_BASE_URL:-none}"'`,
        env
      );
      expect(r.stdout.trim().split('\n')).toEqual([
        'parent=openrouter',
        'function',
        'claude args= route=none ant= or=',
        'base=https://openrouter.ai/api',
      ]);
    });

    it('does not mistake an inherited OpenRouter route for a host key', () => {
      const env = machine('OPENROUTER_API_KEY=sk-or\n');
      const file = join(env.XDG_CONFIG_HOME, 'prequel', 'ai-key.env');
      const r = shell(
        `rm "${file}"; bash --norc --noprofile -c '. "${SCRIPT}"; ` +
          `echo "route=\${PREQUEL_AI_ROUTE:-none} or=\${OPENROUTER_API_KEY:-none} base=\${ANTHROPIC_BASE_URL:-none}"'`,
        env
      );
      expect(r.stdout.trim()).toBe('route=none or=none base=none');
    });

    it('keeps a host key through a child shell', () => {
      const env = { ...machine(), ANTHROPIC_API_KEY: 'host' };
      const r = shell(`bash --norc --noprofile -c '. "${SCRIPT}"; claude'`, env);
      expect(r.stdout.trim()).toBe('claude args= route=anthropic ant=host or=');
    });

    it('keeps the harness route out of the shell itself', () => {
      const r = shell(
        'opencode >/dev/null; echo "${OPENROUTER_API_KEY:-unset}"',
        machine('opencode:OPENROUTER_API_KEY=o\n')
      );
      expect(r.stdout.trim()).toBe('unset');
    });
  });
});
