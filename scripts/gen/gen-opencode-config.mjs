#!/usr/bin/env node
/**
 * `opencode.json`'s MCP block, derived from `/.mcp.json`. `pnpm run gen:opencode` writes it, and
 * `mcp:check`'s M8 holds it. OpenCode reads no root `mcpServers` file, so it is generated.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { openCodePermission } from '../dev/agent-guard.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SOURCE = '.mcp.json';
export const TARGET = 'opencode.json';
export const SCHEMA = 'https://opencode.ai/config.json';

/**
 * One `mcpServers` entry as an OpenCode `mcp` entry. `${VAR}` must become `{env:VAR}`, since
 * OpenCode does not substitute it and the server would get the literal text.
 */
export function toOpencodeServer(server) {
  const out = {
    type: 'local',
    command: [server.command, ...(server.args ?? [])],
    enabled: true,
  };
  const env = server.env ?? {};
  if (Object.keys(env).length > 0) {
    out.environment = Object.fromEntries(
      Object.entries(env).map(([k, v]) => [
        k,
        String(v).replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, '{env:$1}'),
      ])
    );
  }
  return out;
}

export function mcpBlockFrom(mcpJson) {
  const servers = mcpJson.mcpServers ?? {};
  return Object.fromEntries(
    Object.keys(servers)
      .sort()
      .map((name) => [name, toOpencodeServer(servers[name])])
  );
}

export function renderConfig(mcpJson, existing = null) {
  const base = existing === null ? {} : { ...existing };
  const config = {
    ...base,
    $schema: SCHEMA,
    // `autoupdate` is off: the dev image pins OpenCode (`.devcontainer/opencode-pin.sh`).
    autoupdate: false,
    mcp: mcpBlockFrom(mcpJson),
    permission: openCodePermission(),
  };
  return `${JSON.stringify(config, null, 2)}\n`;
}

export function readSource(root = ROOT) {
  return JSON.parse(readFileSync(join(root, SOURCE), 'utf8'));
}

export function currentTarget(root = ROOT) {
  const p = join(root, TARGET);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const want = renderConfig(readSource(), currentTarget());
  const path = join(ROOT, TARGET);
  const had = existsSync(path) ? readFileSync(path, 'utf8') : null;
  if (had === want) {
    console.log(`✓ gen:opencode — ${TARGET} already matches ${SOURCE}`);
  } else {
    writeFileSync(path, want);
    console.log(
      `✓ gen:opencode — ${TARGET} written from ${SOURCE} (${Object.keys(mcpBlockFrom(readSource())).length} server(s))`
    );
  }
}
