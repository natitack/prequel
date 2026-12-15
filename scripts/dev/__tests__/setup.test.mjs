import { describe, expect, it } from 'vitest';

import { checklist, enableMcpServers, run } from '../setup.mjs';

const SERVERS = ['prequel'];
const READY = { gh: true, wrangler: true, ai: true, opencode: {} };

describe('enableMcpServers', () => {
  it('adds every server to settings that list none, keeping what else is there', () => {
    expect(enableMcpServers({ permissions: { allow: ['x'] } }, SERVERS)).toEqual({
      settings: { permissions: { allow: ['x'] }, enabledMcpjsonServers: SERVERS },
      added: SERVERS,
    });
  });

  it('adds only what is missing, after what a person listed', () => {
    const { settings, added } = enableMcpServers({ enabledMcpjsonServers: ['mine'] }, SERVERS);
    expect(added).toEqual(['prequel']);
    expect(settings.enabledMcpjsonServers).toEqual(['mine', 'prequel']);
  });

  it('changes nothing when every server is listed, or all are enabled at once', () => {
    const listed = { enabledMcpjsonServers: SERVERS };
    expect(enableMcpServers(listed, SERVERS)).toEqual({ settings: listed, added: [] });
    const all = { enableAllProjectMcpServers: true };
    expect(enableMcpServers(all, SERVERS)).toEqual({ settings: all, added: [] });
  });
});

describe('checklist', () => {
  it('is empty when nothing is left', () => {
    expect(checklist(READY)).toEqual([]);
  });

  it('names each sign-in left as a command, in the order to do them', () => {
    const left = checklist({ gh: false, wrangler: false, ai: false, opencode: {} });
    expect(left).toHaveLength(3);
    expect(left[0]).toMatch(/gh auth login/);
    expect(left[1]).toMatch(/pnpm run cf:login/);
    expect(left[1]).toMatch(/deploy/);
    expect(left[2]).toMatch(/pnpm run ai:gateway/);
    expect(left[2]).toMatch(/claude/);
    expect(left[2]).toMatch(/opencode auth login/);
  });

  it('asks for OpenCode on its pin only when another version is installed', () => {
    expect(checklist({ ...READY, opencode: { installed: '1.0.0', pinned: '1.0.0' } })).toEqual([]);
    const [line] = checklist({ ...READY, opencode: { installed: '0.9.0', pinned: '1.0.0' } });
    expect(line).toMatch(/0\.9\.0/);
    expect(line).toMatch(/1\.0\.0/);
  });
});

/** A machine in memory: `status` answers each command by its first two words. */
function fakeDeps({ status = {}, files = {}, env = {} } = {}) {
  const written = {};
  const ran = [];
  return {
    written,
    ran,
    deps: {
      root: '/repo',
      env,
      readJson: (path) => written[path] ?? files[path] ?? {},
      writeJson: (path, value) => {
        written[path] = value;
      },
      exists: (path) => path in files,
      sh: (argv) => {
        ran.push(argv.join(' '));
        return status[argv.slice(0, 2).join(' ')] ?? 0;
      },
      opencode: () => ({ installed: null, pinned: '1.0.0' }),
      claudeCredentials: '/home/me/.claude/.credentials.json',
      opencodeAuth: '/home/me/.local/share/opencode/auth.json',
    },
  };
}

describe('run', () => {
  const mcp = { '/repo/.mcp.json': { mcpServers: { prequel: {} } } };

  it('enables the MCP server and says nothing is left on a ready machine', async () => {
    const { deps, written, ran } = fakeDeps({ files: mcp, env: { ANTHROPIC_API_KEY: 'k' } });
    const lines = [];
    expect(await run({ deps, say: (l) => lines.push(l) })).toBe(0);
    expect(written['/repo/.claude/settings.local.json']).toEqual({
      enabledMcpjsonServers: ['prequel'],
    });
    expect(ran).toContain('gh auth setup-git');
    expect(lines.at(-1)).toMatch(/Nothing is left for you/);
  });

  it('writes nothing under --check', async () => {
    const { deps, written, ran } = fakeDeps({ files: mcp, env: { ANTHROPIC_API_KEY: 'k' } });
    await run({ argv: ['--check'], deps, say: () => {} });
    expect(written).toEqual({});
    expect(ran).not.toContain('gh auth setup-git');
  });

  it('lists every sign-in that is missing', async () => {
    const { deps } = fakeDeps({ files: mcp, status: { 'gh auth': 1, 'pnpm exec': 1 } });
    const lines = [];
    await run({ deps, say: (l) => lines.push(l) });
    expect(lines).toContain('Left for you:');
    expect(lines.filter((l) => /^ {2}\d\. /.test(l))).toHaveLength(3);
  });

  it.each([
    ['an Anthropic key', { env: { ANTHROPIC_API_KEY: 'k' } }],
    ['an OpenRouter key', { env: { OPENROUTER_API_KEY: 'k' } }],
    ['the Cloudflare AI Gateway', { env: { PREQUEL_AI_ROUTE: 'gateway' } }],
    ['a Claude sign-in', { files: { '/home/me/.claude/.credentials.json': {} } }],
    ['an OpenCode sign-in', { files: { '/home/me/.local/share/opencode/auth.json': {} } }],
  ])('counts %s as a model provider', async (_label, machine) => {
    const { deps } = fakeDeps({ ...machine, files: { ...mcp, ...machine.files } });
    const lines = [];
    await run({ deps, say: (l) => lines.push(l) });
    expect(lines.at(-1)).toMatch(/Nothing is left for you/);
  });
});
