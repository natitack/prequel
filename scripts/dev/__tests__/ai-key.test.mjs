import { afterAll, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { keyFile, legacyKeyFile, run } from '../ai-key.mjs';

const made = [];
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

function home() {
  const dir = mkdtempSync(join(tmpdir(), 'ai-key-'));
  made.push(dir);
  return { XDG_CONFIG_HOME: join(dir, 'config'), XDG_DATA_HOME: join(dir, 'data') };
}

/** `run` against a fresh data home, answering the provider prompt and the key prompt. */
async function runWith(argv, { env = home(), provider = '', secret = '' } = {}) {
  const out = [];
  const asked = [];
  const code = await run(argv, {
    env,
    ask: async (prompt) => (asked.push(prompt), provider),
    readSecret: async (prompt) => (asked.push(prompt), secret),
    log: (line) => out.push(line),
  });
  return { code, out: out.join('\n'), asked, env, file: keyFile(env) };
}

describe('pnpm run ai:key', () => {
  it('stores an OpenRouter key, readable only by its owner', async () => {
    const r = await runWith(['--', 'openrouter'], { secret: ' sk-or-v1-abc \n' });
    expect(r.code).toBe(0);
    expect(readFileSync(r.file, 'utf8')).toBe('OPENROUTER_API_KEY=sk-or-v1-abc\n');
    expect(statSync(r.file).mode & 0o777).toBe(0o600);
    expect(r.out).toMatch(/OpenRouter in every new terminal/);
    expect(r.out).toMatch(/This terminal keeps its old route: run `exec bash -l`/);
  });

  it('asks for the provider when none is given', async () => {
    const r = await runWith([], { provider: 'Anthropic', secret: 'sk-ant-xyz' });
    expect(r.code).toBe(0);
    expect(r.asked[0]).toMatch(/anthropic or openrouter/);
    expect(readFileSync(r.file, 'utf8')).toBe('ANTHROPIC_API_KEY=sk-ant-xyz\n');
  });

  it("replaces the other provider's key, so one key is stored at a time", async () => {
    const env = home();
    await runWith(['anthropic'], { env, secret: 'sk-ant-1' });
    await runWith(['openrouter'], { env, secret: 'sk-or-2' });
    expect(readFileSync(keyFile(env), 'utf8')).toBe('OPENROUTER_API_KEY=sk-or-2\n');
  });

  it('tightens a file that was readable by others when it replaces it', async () => {
    const env = home();
    mkdirSync(join(env.XDG_CONFIG_HOME, 'prequel'), { recursive: true });
    writeFileSync(keyFile(env), 'ANTHROPIC_API_KEY=old\n', { mode: 0o644 });
    await runWith(['anthropic'], { env, secret: 'sk-ant-new' });
    expect(statSync(keyFile(env)).mode & 0o777).toBe(0o600);
  });

  it('migrates a legacy key file from XDG_DATA_HOME when writing or removing', async () => {
    const env = home();
    mkdirSync(join(env.XDG_DATA_HOME, 'prequel'), { recursive: true });
    writeFileSync(legacyKeyFile(env), 'claude:ANTHROPIC_API_KEY=old-c\n', { mode: 0o600 });
    await runWith(['openrouter', '--for', 'opencode'], { env, secret: 'sk-or-new' });
    expect(existsSync(legacyKeyFile(env))).toBe(false);
    expect(readFileSync(keyFile(env), 'utf8').trim().split('\n').sort()).toEqual([
      'claude:ANTHROPIC_API_KEY=old-c',
      'opencode:OPENROUTER_API_KEY=sk-or-new',
    ]);
  });

  it("warns about a key that does not look like the provider's, and stores it anyway", async () => {
    const r = await runWith(['openrouter'], { secret: 'sk-ant-wrong' });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/usually start with sk-or-/);
  });

  it.each([
    ['an empty key', '  \n', /no key given/],
    ['a key with whitespace inside', 'sk-or a', /whitespace/],
  ])('changes nothing for %s', async (_label, secret, message) => {
    const r = await runWith(['openrouter'], { secret });
    expect(r.code).toBe(1);
    expect(r.out).toMatch(message);
    expect(existsSync(r.file)).toBe(false);
  });

  it.each([[['openai']], [['anthropic', 'openrouter']], [['--remove', 'x']]])(
    'refuses the arguments %j with its usage',
    async (argv) => {
      const r = await runWith(argv);
      expect(r.code).toBe(2);
      expect(r.out).toMatch(/usage: pnpm run ai:key/);
    }
  );

  it('refuses an unknown provider typed at the prompt', async () => {
    const r = await runWith([], { provider: 'gemini' });
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/unknown provider "gemini"/);
  });

  it('--remove deletes the stored key, and is harmless with none', async () => {
    const env = home();
    await runWith(['anthropic'], { env, secret: 'sk-ant-1' });
    const removed = await runWith(['--remove'], { env });
    expect(removed.code).toBe(0);
    expect(existsSync(keyFile(env))).toBe(false);
    const again = await runWith(['--remove'], { env });
    expect(again.code).toBe(0);
    expect(again.out).toMatch(/nothing to remove/);
  });
});

describe('pnpm run ai:key --for <harness>', () => {
  const read = (env) => readFileSync(keyFile(env), 'utf8').trim().split('\n').sort();

  it("stores one harness's key under its own name, readable only by its owner", async () => {
    const r = await runWith(['--', 'openrouter', '--for', 'opencode'], { secret: 'sk-or-1' });
    expect(r.code).toBe(0);
    expect(read(r.env)).toEqual(['opencode:OPENROUTER_API_KEY=sk-or-1']);
    expect(statSync(r.file).mode & 0o777).toBe(0o600);
    expect(r.out).toMatch(/OpenCode uses OpenRouter/);
    expect(r.out).not.toMatch(/Claude Code/);
  });

  it('accepts --for=<harness>, and --for all as the unscoped key', async () => {
    const a = await runWith(['anthropic', '--for=claude'], { secret: 'sk-ant-1' });
    expect(read(a.env)).toEqual(['claude:ANTHROPIC_API_KEY=sk-ant-1']);
    const all = await runWith(['anthropic', '--for', 'all'], { secret: 'sk-ant-2' });
    expect(read(all.env)).toEqual(['ANTHROPIC_API_KEY=sk-ant-2']);
  });

  it('keeps each scope apart: a new key replaces only its own scope', async () => {
    const env = home();
    await runWith(['anthropic'], { env, secret: 'sk-ant-all' });
    await runWith(['anthropic', '--for', 'claude'], { env, secret: 'sk-ant-c1' });
    await runWith(['openrouter', '--for', 'opencode'], { env, secret: 'sk-or-o1' });
    await runWith(['anthropic', '--for', 'claude'], { env, secret: 'sk-ant-c2' });
    await runWith(['openrouter'], { env, secret: 'sk-or-all' });
    expect(read(env)).toEqual([
      'OPENROUTER_API_KEY=sk-or-all',
      'claude:ANTHROPIC_API_KEY=sk-ant-c2',
      'opencode:OPENROUTER_API_KEY=sk-or-o1',
    ]);
  });

  it('puts one harness on its subscription login with `off`, asking for no key', async () => {
    const r = await runWith(['off', '--for', 'claude']);
    expect(r.code).toBe(0);
    expect(r.asked).toEqual([]);
    expect(read(r.env)).toEqual(['claude:PREQUEL_AI=off']);
    expect(r.out).toMatch(/Claude Code uses its own login/);
  });

  it('replaces a harness key with `off`, and `off` with a key', async () => {
    const env = home();
    await runWith(['anthropic', '--for', 'claude'], { env, secret: 'sk-ant-1' });
    await runWith(['off', '--for', 'claude'], { env });
    expect(read(env)).toEqual(['claude:PREQUEL_AI=off']);
    await runWith(['anthropic', '--for', 'claude'], { env, secret: 'sk-ant-2' });
    expect(read(env)).toEqual(['claude:ANTHROPIC_API_KEY=sk-ant-2']);
  });

  it.each([
    [['off']],
    [['off', '--for', 'all']],
    [['anthropic', '--for', 'gemini']],
    [['anthropic', '--for']],
    [['--for', 'claude']],
    [['anthropic', '--nope']],
    [['--remove', 'anthropic', '--for', 'claude']],
  ])('refuses the arguments %j with its usage', async (argv) => {
    const r = await runWith(argv, { secret: 'sk-ant-1' });
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/usage: pnpm run ai:key/);
    expect(existsSync(r.file)).toBe(false);
  });

  it('--remove --for removes one harness and leaves the rest, then the file with the last one', async () => {
    const env = home();
    await runWith(['anthropic'], { env, secret: 'sk-ant-all' });
    await runWith(['openrouter', '--for', 'opencode'], { env, secret: 'sk-or-1' });
    const r = await runWith(['--remove', '--for', 'opencode'], { env });
    expect(r.code).toBe(0);
    expect(read(env)).toEqual(['ANTHROPIC_API_KEY=sk-ant-all']);
    await runWith(['--remove', '--for', 'all'], { env });
    expect(existsSync(keyFile(env))).toBe(false);
  });

  it('--remove --for says so when that harness has nothing stored', async () => {
    const r = await runWith(['--remove', '--for', 'claude']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/nothing to remove/);
  });

  it('plain --remove deletes every scope', async () => {
    const env = home();
    await runWith(['anthropic', '--for', 'claude'], { env, secret: 'sk-ant-1' });
    await runWith(['--remove'], { env });
    expect(existsSync(keyFile(env))).toBe(false);
  });
});
