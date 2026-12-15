#!/usr/bin/env node
/**
 * `pnpm run ai:gateway`: make Cloudflare AI Gateway the default model route for Claude Code and
 * OpenCode, paid from the account's Unified Billing credits, so no Anthropic or OpenRouter key is
 * needed. It finds or creates the gateway `prequel` and an `AI Gateway Run` token with the wrangler
 * login where Cloudflare allows it, and otherwise takes the token at a hidden prompt. It writes two
 * files outside the repository: the token for scripts/dev/ai-env.sh (mode 600), and OpenCode's
 * user config with its Anthropic provider pointed at the gateway.
 *
 * A key of your own still wins (ai-env.sh). `--remove` takes both back out.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';

export const GATEWAY_ID = 'prequel';
const CF_API = 'https://api.cloudflare.com/client/v4';
const PROVIDER_NAME = 'Anthropic through Cloudflare AI Gateway';

const gatewayUrl = (accountId, gatewayId) =>
  `https://gateway.ai.cloudflare.com/v1/${accountId}/${gatewayId}`;

/** A gateway that caches nothing and keeps no prompt logs: prompts hold source code. */
export const createGatewayBody = (id) => ({
  id,
  cache_ttl: 0,
  cache_invalidate_on_update: true,
  collect_logs: false,
  rate_limiting_interval: 0,
  rate_limiting_limit: 0,
});

export const envFileText = ({ accountId, gatewayId, token }) =>
  `PREQUEL_AIG_ACCOUNT_ID=${accountId}\nPREQUEL_AIG_GATEWAY_ID=${gatewayId}\nPREQUEL_AIG_TOKEN=${token}\n`;

/** `config` with OpenCode's Anthropic provider sent through the gateway; the token stays in env. */
export function withGatewayProvider(config, { accountId, gatewayId }) {
  return {
    ...config,
    provider: {
      ...config.provider,
      anthropic: {
        name: PROVIDER_NAME,
        options: {
          baseURL: `${gatewayUrl(accountId, gatewayId)}/anthropic/v1`,
          headers: { 'cf-aig-authorization': 'Bearer {env:CF_AIG_TOKEN}' },
        },
      },
    },
  };
}

/** `config` without the provider `withGatewayProvider` added; anyone else's is left alone. */
export function withoutGatewayProvider(config) {
  if (config.provider?.anthropic?.name !== PROVIDER_NAME) return config;
  const rest = { ...config.provider };
  delete rest.anthropic;
  const next = { ...config, provider: rest };
  if (Object.keys(rest).length === 0) delete next.provider;
  return next;
}

function paths(env) {
  const data = env.XDG_DATA_HOME || join(homedir(), '.local', 'share');
  const config = env.XDG_CONFIG_HOME || join(homedir(), '.config');
  return {
    envFile: join(data, 'prequel', 'ai-gateway.env'),
    openCode: join(config, 'opencode', 'opencode.json'),
  };
}

/** OpenCode's user config as JSON, `{}` when absent, or null when it cannot be parsed. */
function readOpenCode(path) {
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function writeOpenCode(path, config, log) {
  if (config === null) {
    log(`! could not read ${path} as plain JSON, so it is unchanged: wire OpenCode by hand`);
    return;
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
}

/** Finds the gateway, or creates it with the first of `tokens` Cloudflare lets create one. */
async function ensureGateway(api, accountId, tokens, log) {
  const base = `/accounts/${accountId}/ai-gateway/gateways`;
  for (const token of tokens) {
    if ((await api(token, 'GET', `${base}/${GATEWAY_ID}`)).status === 200) return true;
  }
  for (const token of tokens) {
    const made = await api(token, 'POST', base, createGatewayBody(GATEWAY_ID));
    if (made.status === 200) {
      log(`✓ created the AI Gateway "${GATEWAY_ID}" (no caching, no prompt logs)`);
      return true;
    }
  }
  log(
    `✗ neither the wrangler login nor the token may create a gateway. Create one named ` +
      `"${GATEWAY_ID}" at https://dash.cloudflare.com/?to=/:account/ai/ai-gateway, then run ` +
      '`pnpm run ai:gateway` again.'
  );
  return false;
}

async function tokenIsActive(api, accountId, token) {
  for (const path of ['/user/tokens/verify', `/accounts/${accountId}/tokens/verify`]) {
    const r = await api(token, 'GET', path);
    if (r.status === 200 && r.json?.result?.status === 'active') return true;
  }
  return false;
}

const TOKEN_NAME = 'prequel AI Gateway';

/**
 * An `AI Gateway Run` token made with the login itself, or why not: `groupId` is the permission's
 * id when the login may look it up, which lets the dashboard link come prefilled.
 */
async function mintToken(api, loginToken, accountId) {
  const groups = await api(
    loginToken,
    'GET',
    `/user/tokens/permission_groups?name=${encodeURIComponent('AI Gateway Run')}`
  );
  const groupId = groups.status === 200 ? (groups.json?.result?.[0]?.id ?? null) : null;
  if (!groupId) return { token: null, groupId: null };
  const made = await api(loginToken, 'POST', '/user/tokens', {
    name: TOKEN_NAME,
    policies: [
      {
        effect: 'allow',
        resources: { [`com.cloudflare.api.account.${accountId}`]: '*' },
        permission_groups: [{ id: groupId }],
      },
    ],
  });
  const token = made.status === 200 ? (made.json?.result?.value ?? null) : null;
  return { token, groupId };
}

/** The dashboard's token page, prefilled with the permission when its id is known. */
export function tokenPageUrl(groupId) {
  if (!groupId) return 'https://dash.cloudflare.com/profile/api-tokens';
  const keys = encodeURIComponent(JSON.stringify([{ key: groupId, type: 'run' }]));
  const name = encodeURIComponent(TOKEN_NAME);
  return `https://dash.cloudflare.com/?to=/:account/api-tokens&permissionGroupKeys=${keys}&name=${name}`;
}

const FLAGS = ['--remove', '--if-missing', '--'];

export async function run(argv, deps) {
  const { env, api, login, readSecret, log } = deps;
  const unknown = argv.filter((a) => !FLAGS.includes(a));
  if (unknown.length) {
    log(`ai:gateway: unknown argument ${unknown[0]} (only --remove, --if-missing)`);
    return 2;
  }
  const { envFile, openCode } = paths(env);

  if (argv.includes('--remove')) {
    rmSync(envFile, { force: true });
    const config = readOpenCode(openCode);
    if (config !== null && existsSync(openCode))
      writeOpenCode(openCode, withoutGatewayProvider(config), log);
    log('✓ removed: new shells reach a model by your key or your `claude`/`opencode` login');
    return 0;
  }
  // After `wrangler login`: set up only when nothing else gives the agents a model.
  if (
    argv.includes('--if-missing') &&
    (existsSync(envFile) || env.ANTHROPIC_API_KEY || env.OPENROUTER_API_KEY)
  )
    return 0;

  const { token: loginToken, accountId } = await login();
  const minted = await mintToken(api, loginToken, accountId);
  let token = minted.token;
  if (token) log(`✓ created the API token "${TOKEN_NAME}" (AI Gateway · Run) with your login`);
  else {
    log(
      'Create an API token with the permission Account · AI Gateway · Run, at\n' +
        `  ${tokenPageUrl(minted.groupId)}\n` +
        'Add AI Gateway · Edit too only if a step below says the gateway could not be created.'
    );
    token = (await readSecret('AI Gateway token (hidden): ')).trim();
  }
  if (!token) {
    log('✗ no token given; nothing changed');
    return 1;
  }
  if (!(await tokenIsActive(api, accountId, token))) {
    log('✗ Cloudflare says that token is not active; nothing changed');
    return 1;
  }
  if (!(await ensureGateway(api, accountId, [loginToken, token], log))) return 1;

  mkdirSync(dirname(envFile), { recursive: true });
  writeFileSync(envFile, envFileText({ accountId, gatewayId: GATEWAY_ID, token }), { mode: 0o600 });
  const config = readOpenCode(openCode);
  const wired = config && withGatewayProvider(config, { accountId, gatewayId: GATEWAY_ID });
  writeOpenCode(openCode, wired, log);
  log(
    `✓ wrote ${envFile}\n` +
      '✓ Claude Code and OpenCode use the gateway in every new shell, unless ANTHROPIC_API_KEY or\n' +
      '  OPENROUTER_API_KEY is set (PREQUEL_AI=off keeps a subscription login in charge).\n' +
      'Requests are paid from Unified Billing credits: buy them in the dashboard under AI Gateway\n' +
      '(Cloudflare adds a 5% fee to each purchase).'
  );
  return 0;
}

async function cfApi(token, method, path, body) {
  const res = await fetch(`${CF_API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

/** A line from the terminal without echoing it, or all of stdin when it is not a terminal. */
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

if (import.meta.url === `file://${process.argv[1]}`) {
  const { cloudflareLogin } = await import('../deploy/deploy.mjs');
  run(process.argv.slice(2), {
    env: process.env,
    api: cfApi,
    login: cloudflareLogin,
    readSecret,
    log: (line) => console.log(line),
  })
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(`ai:gateway: ${err.message}`);
      process.exit(1);
    });
}
