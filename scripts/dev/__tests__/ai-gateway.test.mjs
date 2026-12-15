import { afterAll, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  GATEWAY_ID,
  createGatewayBody,
  envFileText,
  run,
  withGatewayProvider,
  withoutGatewayProvider,
} from '../ai-gateway.mjs';

const made = [];
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

function homes() {
  const dir = mkdtempSync(join(tmpdir(), 'ai-gateway-'));
  made.push(dir);
  return { XDG_DATA_HOME: join(dir, 'data'), XDG_CONFIG_HOME: join(dir, 'config') };
}

/**
 * A Cloudflare API stand-in: `gateways` holds the ids that exist, `canCreate` the tokens allowed
 * to create one, `active` the tokens /tokens/verify accepts, `groupId` what the permission-group
 * lookup answers the login (null: refused), and `minted` the token it may create (null: refused).
 */
function fakeApi({
  gateways = [],
  canCreate = ['oauth'],
  active = ['aig', 'minted'],
  groupId = null,
  minted = null,
} = {}) {
  const calls = [];
  const api = async (token, method, path, body) => {
    calls.push({ token, method, path, body });
    if (path.startsWith('/user/tokens/permission_groups'))
      return groupId ? { status: 200, json: { result: [{ id: groupId }] } } : { status: 403 };
    if (path === '/user/tokens' && method === 'POST')
      return minted ? { status: 200, json: { result: { value: minted } } } : { status: 403 };
    if (path.endsWith(`/ai-gateway/gateways/${GATEWAY_ID}`) && method === 'GET')
      return gateways.includes(GATEWAY_ID) ? { status: 200 } : { status: 404 };
    if (path.endsWith('/ai-gateway/gateways') && method === 'POST') {
      if (!canCreate.includes(token)) return { status: 403 };
      gateways.push(body.id);
      return { status: 200 };
    }
    if (path.endsWith('/tokens/verify'))
      return active.includes(token)
        ? { status: 200, json: { result: { status: 'active' } } }
        : { status: 401 };
    return { status: 404 };
  };
  return { api, calls, gateways };
}

function deps(env, api, { secret = 'aig' } = {}) {
  const out = [];
  const asked = [];
  return {
    out,
    asked,
    deps: {
      env,
      api,
      login: async () => ({ token: 'oauth', accountId: 'acc1' }),
      readSecret: async (prompt) => {
        asked.push(prompt);
        return secret;
      },
      log: (line) => out.push(line),
    },
  };
}

describe('the pure parts', () => {
  it('creates a gateway that keeps no prompt logs', () => {
    expect(createGatewayBody('prequel')).toMatchObject({ id: 'prequel', collect_logs: false });
  });

  it('writes a data file holding only the three names ai-env.sh reads', () => {
    expect(envFileText({ accountId: 'a', gatewayId: 'g', token: 't' })).toBe(
      'PREQUEL_AIG_ACCOUNT_ID=a\nPREQUEL_AIG_GATEWAY_ID=g\nPREQUEL_AIG_TOKEN=t\n'
    );
  });

  it("points OpenCode's Anthropic provider at the gateway, keeping the rest of the config", () => {
    const next = withGatewayProvider(
      { theme: 'x', provider: { openrouter: { a: 1 } } },
      { accountId: 'a', gatewayId: 'g' }
    );
    expect(next.theme).toBe('x');
    expect(next.provider.openrouter).toEqual({ a: 1 });
    expect(next.provider.anthropic.options).toEqual({
      baseURL: 'https://gateway.ai.cloudflare.com/v1/a/g/anthropic/v1',
      headers: { 'cf-aig-authorization': 'Bearer {env:CF_AIG_TOKEN}' },
    });
  });

  it('takes the provider back out, and only its own', () => {
    const on = withGatewayProvider(
      { provider: { openrouter: {} } },
      { accountId: 'a', gatewayId: 'g' }
    );
    expect(withoutGatewayProvider(on)).toEqual({ provider: { openrouter: {} } });
    const theirs = { provider: { anthropic: { options: { baseURL: 'https://mine' } } } };
    expect(withoutGatewayProvider(theirs)).toEqual(theirs);
  });
});

describe('pnpm run ai:gateway', () => {
  it('creates the gateway with the wrangler login, then stores the token and wires OpenCode', async () => {
    const env = homes();
    const { api, gateways } = fakeApi();
    const { deps: d } = deps(env, api);
    expect(await run([], d)).toBe(0);
    expect(gateways).toEqual([GATEWAY_ID]);
    const file = join(env.XDG_DATA_HOME, 'prequel', 'ai-gateway.env');
    expect(readFileSync(file, 'utf8')).toBe(
      envFileText({ accountId: 'acc1', gatewayId: GATEWAY_ID, token: 'aig' })
    );
    expect(statSync(file).mode & 0o777).toBe(0o600);
    const oc = JSON.parse(
      readFileSync(join(env.XDG_CONFIG_HOME, 'opencode', 'opencode.json'), 'utf8')
    );
    expect(oc.provider.anthropic.options.baseURL).toContain('/acc1/prequel/anthropic/v1');
  });

  it('leaves an existing gateway alone', async () => {
    const { api, calls } = fakeApi({ gateways: [GATEWAY_ID] });
    const { deps: d } = deps(homes(), api);
    expect(await run([], d)).toBe(0);
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('falls back to the pasted token when the wrangler login may not create a gateway', async () => {
    const { api, gateways } = fakeApi({ canCreate: ['aig'] });
    const { deps: d } = deps(homes(), api);
    expect(await run([], d)).toBe(0);
    expect(gateways).toEqual([GATEWAY_ID]);
  });

  it('says how to create the gateway by hand when neither token may, and writes nothing', async () => {
    const env = homes();
    const { api } = fakeApi({ canCreate: [] });
    const { deps: d, out } = deps(env, api);
    expect(await run([], d)).toBe(1);
    expect(out.join('\n')).toMatch(
      /named "prequel" at https:\/\/dash\.cloudflare\.com\S*ai-gateway/
    );
    expect(existsSync(join(env.XDG_DATA_HOME, 'prequel', 'ai-gateway.env'))).toBe(false);
  });

  it('refuses a token Cloudflare does not call active, and writes nothing', async () => {
    const env = homes();
    const { api } = fakeApi({ gateways: [GATEWAY_ID], active: [] });
    const { deps: d, out } = deps(env, api);
    expect(await run([], d)).toBe(1);
    expect(out.join('\n')).toMatch(/not active/);
    expect(existsSync(join(env.XDG_DATA_HOME, 'prequel', 'ai-gateway.env'))).toBe(false);
  });

  it('never prints the token', async () => {
    const { api } = fakeApi({ gateways: [GATEWAY_ID], active: ['s3cr3t-token'] });
    const { deps: d, out } = deps(homes(), api, { secret: 's3cr3t-token' });
    expect(await run([], d)).toBe(0);
    expect(out.join('\n')).not.toContain('s3cr3t');
  });

  it('--remove deletes the file and its OpenCode provider, keeping the rest', async () => {
    const env = homes();
    const { api } = fakeApi();
    await run([], deps(env, api).deps);
    const ocPath = join(env.XDG_CONFIG_HOME, 'opencode', 'opencode.json');
    const oc = JSON.parse(readFileSync(ocPath, 'utf8'));
    writeFileSync(ocPath, JSON.stringify({ ...oc, theme: 'kept' }));
    expect(await run(['--remove'], deps(env, api).deps)).toBe(0);
    expect(existsSync(join(env.XDG_DATA_HOME, 'prequel', 'ai-gateway.env'))).toBe(false);
    expect(JSON.parse(readFileSync(ocPath, 'utf8'))).toEqual({ theme: 'kept' });
  });

  it('keeps an OpenCode config it cannot parse, rather than overwriting it', async () => {
    const env = homes();
    mkdirSync(join(env.XDG_CONFIG_HOME, 'opencode'), { recursive: true });
    const ocPath = join(env.XDG_CONFIG_HOME, 'opencode', 'opencode.json');
    writeFileSync(ocPath, '{ // a comment\n}');
    const { api } = fakeApi();
    const { deps: d, out } = deps(env, api);
    expect(await run([], d)).toBe(0);
    expect(readFileSync(ocPath, 'utf8')).toBe('{ // a comment\n}');
    expect(out.join('\n')).toMatch(/could not read .*opencode\.json/);
  });

  it('creates the token itself when the Cloudflare login may, and asks for nothing', async () => {
    const env = homes();
    const { api, calls } = fakeApi({ groupId: 'run-group', minted: 'minted' });
    const { deps: d, asked } = deps(env, api);
    expect(await run([], d)).toBe(0);
    expect(asked).toEqual([]);
    const create = calls.find((c) => c.path === '/user/tokens');
    expect(create.body.policies[0].permission_groups).toEqual([{ id: 'run-group' }]);
    expect(Object.keys(create.body.policies[0].resources)).toEqual([
      'com.cloudflare.api.account.acc1',
    ]);
    expect(readFileSync(join(env.XDG_DATA_HOME, 'prequel', 'ai-gateway.env'), 'utf8')).toContain(
      'PREQUEL_AIG_TOKEN=minted'
    );
  });

  it('prefills the token page with the permission when it may look it up but not create', async () => {
    const { api } = fakeApi({ groupId: 'run-group' });
    const { deps: d, out, asked } = deps(homes(), api);
    expect(await run([], d)).toBe(0);
    expect(asked).toHaveLength(1);
    expect(out.join('\n')).toContain(
      `permissionGroupKeys=${encodeURIComponent(JSON.stringify([{ key: 'run-group', type: 'run' }]))}`
    );
  });

  it('points at the plain token page when it may not look the permission up', async () => {
    const { deps: d, out } = deps(homes(), fakeApi().api);
    expect(await run([], d)).toBe(0);
    expect(out.join('\n')).toContain('https://dash.cloudflare.com/profile/api-tokens');
  });

  it('--if-missing does nothing once a gateway file exists', async () => {
    const env = homes();
    await run([], deps(env, fakeApi().api).deps);
    const { api, calls } = fakeApi();
    const { deps: d, asked } = deps(env, api);
    expect(await run(['--if-missing'], d)).toBe(0);
    expect(calls).toEqual([]);
    expect(asked).toEqual([]);
  });

  it('--if-missing does nothing when a key of your own is set', async () => {
    const env = { ...homes(), ANTHROPIC_API_KEY: 'sk' };
    const { api, calls } = fakeApi();
    expect(await run(['--if-missing'], deps(env, api).deps)).toBe(0);
    expect(calls).toEqual([]);
  });

  it('rejects an unknown flag', async () => {
    const { deps: d } = deps(homes(), fakeApi().api);
    expect(await run(['--nope'], d)).toBe(2);
  });
});
