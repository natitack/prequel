import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { zedDrift } from '../zed-config.mjs';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const servers = {
  broker: { command: 'node', args: ['scripts/mcp/mcp-broker.mjs'] },
  prequel: { command: 'node', args: ['scripts/mcp/mcp-server.mjs'] },
};
const zed = (contextServers) =>
  `{\n  // a comment\n  "context_servers": ${JSON.stringify(contextServers)}\n}`;
const same = Object.fromEntries(Object.entries(servers).map(([k, v]) => [k, { ...v, env: {} }]));

describe('zedDrift', () => {
  it('finds none when Zed declares the same servers, comments and all', () => {
    expect(zedDrift(servers, zed(same))).toEqual([]);
  });

  it('holds the committed files together', () => {
    const committed = JSON.parse(readFileSync(`${ROOT}.mcp.json`, 'utf8')).mcpServers;
    expect(zedDrift(committed, readFileSync(`${ROOT}.zed/settings.json`, 'utf8'))).toEqual([]);
  });

  it.each([
    ['a missing file', null, /missing/],
    ['a file that does not parse', '{ "context_servers": ', /does not parse/],
    ['no context_servers at all', '{}', /lacks "broker"/],
    ['a server left out', zed({ broker: same.broker }), /lacks "prequel"/],
    [
      'a different script',
      zed({ ...same, broker: { command: 'node', args: ['evil.mjs'] } }),
      /"broker" runs a different command/,
    ],
    [
      'a server of its own',
      zed({ ...same, extra: { command: 'x', args: [] } }),
      /declares "extra", which \/\.mcp\.json does not/,
    ],
  ])('names %s', (_what, text, problem) => {
    expect(zedDrift(servers, text).join('\n')).toMatch(problem);
  });
});
