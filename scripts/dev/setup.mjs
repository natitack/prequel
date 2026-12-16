#!/usr/bin/env node
/**
 * `pnpm run setup`: from a fresh dev container to a working setup. It does each step that needs
 * no person, then prints the sign-ins left: GitHub, Cloudflare and one model route for an agent.
 * It reads no credential, only whether one is there. docs/devcontainer.md
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * Claude Code's per-machine project settings, with every `.mcp.json` server enabled: an editor
 * that hosts Claude over ACP shows no prompt, and an unlisted server never starts.
 */
export function enableMcpServers(local, names) {
  if (local.enableAllProjectMcpServers === true) return { settings: local, added: [] };
  const enabled = Array.isArray(local.enabledMcpjsonServers) ? local.enabledMcpjsonServers : [];
  const added = names.filter((name) => !enabled.includes(name));
  if (added.length === 0) return { settings: local, added };
  return { settings: { ...local, enabledMcpjsonServers: [...enabled, ...added] }, added };
}

/** What is left for a person, one command per line, in order. Empty when nothing is. */
export function checklist({ gh, wrangler, ai, opencode = {} }) {
  const left = [];
  if (!gh) left.push('Sign in to GitHub (kept in a volume across rebuilds): gh auth login');
  if (!wrangler)
    left.push(
      'Sign in to Cloudflare, to deploy and to give the agents a model through AI Gateway: ' +
        'pnpm run cf:login (wrangler login, then ai:gateway;' +
        ' `-- --device` where the browser cannot reach the callback port)'
    );
  if (!ai)
    left.push(
      'Give an agent a model: `pnpm run ai:gateway` (paid from Cloudflare credits), or run ' +
        '`claude` and sign in, or `opencode auth login`, or export ANTHROPIC_API_KEY or ' +
        'OPENROUTER_API_KEY on the host before the container starts'
    );
  if (opencode.installed && opencode.installed !== opencode.pinned)
    left.push(
      `Put OpenCode back on its pin: it is ${opencode.installed}, the pin is ${opencode.pinned} ` +
        '(.devcontainer/opencode-pin.sh): rebuild the dev container'
    );
  return left;
}

/** What the machine answers: every probe and every command `run` makes. */
const realDeps = (root = ROOT, env = process.env) => ({
  root,
  env,
  readJson: (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {}),
  writeJson: (path, value) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  },
  exists: existsSync,
  /** Exit status of a command, its output discarded. */
  sh: (argv) =>
    spawnSync(argv[0], argv.slice(1), { cwd: root, stdio: 'ignore', timeout: 60_000 }).status ?? 1,
  /** The OpenCode on PATH (null when absent) and the version the image pins. */
  opencode: () => {
    const pin = readFileSync(join(root, '.devcontainer', 'opencode-pin.sh'), 'utf8');
    const out = spawnSync('opencode', ['--version'], { encoding: 'utf8', timeout: 10_000 });
    return {
      installed: out.status === 0 ? out.stdout.trim() || null : null,
      pinned: /^OPENCODE_VERSION=(\S+)$/m.exec(pin)?.[1] ?? null,
    };
  },
  claudeCredentials: join(env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), '.credentials.json'),
  opencodeAuth: join(
    env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'),
    'opencode',
    'auth.json'
  ),
});

const mark = (ok) => (ok ? '  ok      ' : '  left    ');

export async function run({ argv = [], deps = realDeps(), say = console.log } = {}) {
  const apply = !argv.includes('--check');
  const { root, env } = deps;
  say(`setup: ${apply ? 'configuring' : 'checking'} ${root}`);

  const servers = Object.keys(deps.readJson(join(root, '.mcp.json')).mcpServers ?? {});
  const localPath = join(root, '.claude', 'settings.local.json');
  const mcp = enableMcpServers(deps.readJson(localPath), servers);
  if (mcp.added.length > 0 && apply) deps.writeJson(localPath, mcp.settings);
  say(`${mark(mcp.added.length === 0 || apply)} Claude Code starts this repository's MCP server`);

  const gh = deps.sh(['gh', 'auth', 'status']) === 0;
  if (gh && apply) deps.sh(['gh', 'auth', 'setup-git']);
  say(`${mark(gh)} git pushes as your GitHub sign-in`);

  // `auth token` fails when no one is signed in; `whoami` exits 0 either way.
  const wrangler = deps.sh(['pnpm', 'exec', 'wrangler', 'auth', 'token']) === 0;
  say(`${mark(wrangler)} wrangler is signed in to Cloudflare`);

  const route = env.PREQUEL_AI_ROUTE;
  const ai =
    Boolean(route || env.ANTHROPIC_API_KEY || env.OPENROUTER_API_KEY) ||
    deps.exists(deps.claudeCredentials) ||
    deps.exists(deps.opencodeAuth);
  say(`${mark(ai)} an agent has a model route${route ? ` (${route})` : ''}`);

  const opencode = deps.opencode();
  const left = checklist({ gh, wrangler, ai, opencode });
  say('');
  if (left.length === 0) say('Nothing is left for you. Next: pnpm run dev');
  else {
    say('Left for you:');
    left.forEach((line, i) => say(`  ${i + 1}. ${line}`));
    say('Run `pnpm run setup` again after any of them; it says what is still left.');
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await run({ argv: process.argv.slice(2) });
}
