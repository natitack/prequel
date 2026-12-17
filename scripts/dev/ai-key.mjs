#!/usr/bin/env node
/**
 * `pnpm run ai:key [anthropic|openrouter]`: store one provider key for Claude Code and OpenCode,
 * taken at a hidden prompt (or from stdin when it is not a terminal). It goes to
 * ~/.local/share/prequel/ai-key.env, mode 600 on the data volume, which scripts/dev/ai-env.sh reads
 * in every new shell, so no host variable and no container rebuild are needed. A key exported on
 * the host still wins. `--remove` deletes the stored key.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';

/** Each provider: the variable ai-env.sh routes by, and the prefix its keys carry. */
export const PROVIDERS = {
  anthropic: { label: 'Anthropic', variable: 'ANTHROPIC_API_KEY', prefix: 'sk-ant-' },
  openrouter: { label: 'OpenRouter', variable: 'OPENROUTER_API_KEY', prefix: 'sk-or-' },
};

const USAGE = 'usage: pnpm run ai:key -- [anthropic|openrouter] | --remove';

export const keyFile = (env) =>
  join(env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'prequel', 'ai-key.env');

export async function run(argv, deps) {
  const { env, ask, readSecret, log } = deps;
  const args = argv.filter((a) => a !== '--');
  const file = keyFile(env);

  if (args.includes('--remove')) {
    if (args.length > 1) {
      log(USAGE);
      return 2;
    }
    const had = existsSync(file);
    rmSync(file, { force: true });
    log(had ? `✓ removed ${file}` : `nothing to remove: ${file} does not exist`);
    return 0;
  }
  if (args.length > 1 || (args[0] && !(args[0] in PROVIDERS))) {
    log(USAGE);
    return 2;
  }

  const name = (args[0] ?? (await ask('Provider (anthropic or openrouter): ')))
    .trim()
    .toLowerCase();
  const provider = PROVIDERS[name];
  if (!provider) {
    log(`✗ unknown provider "${name}"; ${USAGE}`);
    return 2;
  }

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

  mkdirSync(dirname(file), { recursive: true });
  // One stored key at a time: a new one replaces the other provider's.
  rmSync(file, { force: true });
  writeFileSync(file, `${provider.variable}=${key}\n`, { mode: 0o600 });

  log(`✓ wrote ${file}`);
  log(
    `✓ Claude Code and OpenCode use ${provider.label} in every new terminal and Zed agent thread,\n` +
      '  unless the host exports ANTHROPIC_API_KEY or OPENROUTER_API_KEY, which wins.'
  );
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
