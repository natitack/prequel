import { afterAll, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { keyFile, run } from '../ai-key.mjs';

const made = [];
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

function home() {
  const dir = mkdtempSync(join(tmpdir(), 'ai-key-'));
  made.push(dir);
  return { XDG_DATA_HOME: dir };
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
    mkdirSync(join(env.XDG_DATA_HOME, 'prequel'));
    writeFileSync(keyFile(env), 'ANTHROPIC_API_KEY=old\n', { mode: 0o644 });
    await runWith(['anthropic'], { env, secret: 'sk-ant-new' });
    expect(statSync(keyFile(env)).mode & 0o777).toBe(0o600);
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
