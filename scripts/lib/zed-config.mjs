/**
 * Whether Zed's project settings declare the MCP servers `/.mcp.json` does.
 * `.zed/settings.json` is JSON with comments, which `mcp:check` M11 reads
 * through here.
 */
import { codeOnly } from './code-only.mjs';

/** Every way `text` (the settings file, or null when absent) differs from `servers`. */
export function zedDrift(servers, text) {
  if (text === null) return ['the file is missing'];
  let zed;
  try {
    zed = JSON.parse(codeOnly(text, 'js')).context_servers ?? {};
  } catch (e) {
    return [`it does not parse (${e.message})`];
  }
  const out = [];
  for (const name of Object.keys(servers)) {
    const ours = servers[name];
    const theirs = Object.hasOwn(zed, name) ? zed[name] : null;
    if (!theirs) out.push(`context_servers lacks "${name}"`);
    else if (
      theirs.command !== ours.command ||
      JSON.stringify(theirs.args) !== JSON.stringify(ours.args)
    )
      out.push(`"${name}" runs a different command than /.mcp.json's`);
  }
  for (const name of Object.keys(zed))
    if (!Object.hasOwn(servers, name))
      out.push(`context_servers declares "${name}", which /.mcp.json does not`);
  return out;
}
