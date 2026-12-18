#!/usr/bin/env node
/**
 * `pnpm run ai:key [anthropic|openrouter|off] [--for claude|opencode|all]`: store a provider key
 * for Claude Code and OpenCode, taken at a hidden prompt (or from stdin when it is not a
 * terminal). It goes to ~/.config/prequel/ai-key.env, mode 600 on the shared identity volume, which
 * scripts/dev/ai-env.sh reads in every new shell, so no host variable and no container rebuild are
 * needed. With `--for <harness>` the key serves that harness alone and beats a host key; `off`
 * puts a harness on its own login. A key exported on the host still beats an unscoped one.
 * `--remove` deletes the stored keys, or one harness's with `--for`.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';

/** Each provider: the variable ai-env.sh routes by, and the prefix its keys carry. */
export const PROVIDERS = {
  anthropic: { label: 'Anthropic', variable: 'ANTHROPIC_API_KEY', prefix: 'sk-ant-' },
  openrouter: { label: 'OpenRouter', variable: 'OPENROUTER_API_KEY', prefix: 'sk-or-' },
};

/** The harnesses a key can be scoped to, as ai-env.sh names them. */
const HARNESSES = { claude: 'Claude Code', opencode: 'OpenCode' };

const USAGE =
  'usage: pnpm run ai:key -- [anthropic|openrouter|off] [--for claude|opencode|all] | --remove [--for claude|opencode|all]';

export const keyFile = (env) =>
  join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'prequel', 'ai-key.env');

export const legacyKeyFile = (env) =>
  join(env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'prequel', 'ai-key.env');

/** `{ remove, scope, positional }`, scope being a harness or '' for all; null on bad arguments. */
function parse(argv) {
  const out = { remove: false, scope: '', positional: [] };
  const args = argv.filter((a) => a !== '--');
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--remove') {
      out.remove = true;
    } else if (arg === '--for' || arg.startsWith('--for=')) {
      const scope = arg === '--for' ? args[++i] : arg.slice('--for='.length);
      if (scope !== 'all' && !Object.hasOwn(HARNESSES, scope)) return null;
      out.scope = scope === 'all' ? '' : scope;
    } else if (arg.startsWith('--')) {
      return null;
    } else {
      out.positional.push(arg);
    }
  }
  return out;
}

/** The harness a stored line belongs to, or '' when it serves every harness. */
const lineScope = (line) => (line.includes(':') ? line.slice(0, line.indexOf(':')) : '');

const readLines = (file) =>
  existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];

/** Rewrite the file with `lines`, mode 600, or delete it when nothing is left. */
function store(file, lines) {
  rmSync(file, { force: true });
  if (!lines.length) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${lines.join('\n')}\n`, { mode: 0o600 });
}

const who = (scope) => (scope ? HARNESSES[scope] : 'Claude Code and OpenCode');

const RELOAD = '  This terminal keeps its old route: run `exec bash -l`, or open a new one.';

export async function run(argv, deps) {
  const { env, ask, readSecret, log } = deps;
  const args = parse(argv);
  const file = keyFile(env);
  const legacy = legacyKeyFile(env);
  const currentLines = () => (existsSync(file) ? readLines(file) : readLines(legacy));
  if (!args || (args.remove && args.positional.length) || args.positional.length > 1) {
    log(USAGE);
    return 2;
  }
  const { scope } = args;

  if (args.remove) {
    const had = currentLines();
    const kept = scope ? had.filter((line) => lineScope(line) !== scope) : [];
    if (kept.length === had.length) {
      log(`nothing to remove${scope ? ` for ${who(scope)}` : ''}: ${file}`);
      return 0;
    }
    store(file, kept);
    if (legacy !== file) rmSync(legacy, { force: true });
    log(`✓ removed ${scope ? `${who(scope)} from ` : ''}${file}`);
    log(RELOAD);
    return 0;
  }

  const choices = scope ? 'anthropic, openrouter or off' : 'anthropic or openrouter';
  const name = (args.positional[0] ?? (await ask(`Provider (${choices}): `))).trim().toLowerCase();
  const login = name === 'off' && scope;
  const provider = Object.hasOwn(PROVIDERS, name) ? PROVIDERS[name] : undefined;
  if (!provider && !login) {
    log(`✗ unknown provider "${name}"; ${USAGE}`);
    return 2;
  }

  let entry;
  if (login) {
    entry = `${scope}:PREQUEL_AI=off`;
  } else {
    const key = (await readSecret(`${provider.label} API key (hidden): `)).trim();
    if (!key) {
      log('✗ no key given; nothing changed');
      return 1;
    }
    if (/\s/.test(key)) {
      log('✗ that key contains whitespace; nothing changed');
      return 1;
    }
    if (!key.startsWith(provider.prefix))
      log(`! ${provider.label} keys usually start with ${provider.prefix}; stored it anyway`);
    entry = `${scope ? `${scope}:` : ''}${provider.variable}=${key}`;
  }

  // One entry per scope: a new key replaces that scope's, and leaves the other scopes alone.
  store(file, [...currentLines().filter((line) => lineScope(line) !== scope), entry]);
  if (legacy !== file && existsSync(legacy)) rmSync(legacy, { force: true });

  log(`✓ wrote ${file}`);
  if (login) {
    log(
      `✓ ${who(scope)} uses its own login (/login or auth login) in every new terminal and Zed agent thread.`
    );
  } else if (scope) {
    log(
      `✓ ${who(scope)} uses ${provider.label} in every new terminal and Zed agent thread,\n` +
        '  even when the host exports a key.'
    );
  } else {
    log(
      `✓ Claude Code and OpenCode use ${provider.label} in every new terminal and Zed agent thread,\n` +
        '  unless the host exports ANTHROPIC_API_KEY or OPENROUTER_API_KEY, which wins.'
    );
  }
  log(RELOAD);
  return 0;
}

/** A line read without echoing it, or all of stdin when it is not a terminal. */
async function readSecret(prompt) {
  if (!process.stdin.isTTY) {
    let text = '';
    for await (const chunk of process.stdin) text += chunk;
    return text;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  process.stdout.write(prompt);
  rl._writeToOutput = () => {};
  const line = await new Promise((resolve) => rl.question('', resolve));
  rl.close();
  process.stdout.write('\n');
  return line;
}

/** A visible line from the terminal; with no terminal there is no one to ask. */
async function ask(prompt) {
  if (!process.stdin.isTTY) return '';
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const line = await new Promise((resolve) => rl.question(prompt, resolve));
  rl.close();
  return line;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run(process.argv.slice(2), {
    env: process.env,
    ask,
    readSecret,
    log: (line) => console.log(line),
  })
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(`ai:key: ${err.message}`);
      process.exit(1);
    });
}
