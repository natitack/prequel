#!/usr/bin/env node
/**
 * MCP wiring oracle (`pnpm run mcp:check`): a config that breaks only in another session fails
 * silently, so each assertion below is offline and deterministic.
 */

/**
 * M1 keeps `.mcp.json` and `.vscode/mcp.json` in step: two editors must offer the same tools.
 * M5 pins that no `reset:*`, `deploy` or `maintenance` script is reachable through a tool.
 * M11 does the same for Zed, which reads neither committed config.
 * M9 refuses a tool run from another tree; a name the target tree does not declare is refused too.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { deriveTools, derivePrompts, handle, REPO } from '../mcp/mcp-server.mjs';
import { zedDrift } from '../lib/zed-config.mjs';

const failures = [];
const fail = (id, msg, fix) => failures.push({ id, msg, fix });

const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(REPO, rel), 'utf8'));

const ROOT_CFG = '.mcp.json';
const CODE_CFG = '.vscode/mcp.json';

const root = readJson(ROOT_CFG).mcpServers ?? {};
const code = readJson(CODE_CFG).servers ?? {};

const rootNames = Object.keys(root).sort();
const codeNames = Object.keys(code).sort();

if (rootNames.join(',') !== codeNames.join(',')) {
  fail(
    'M1',
    `${ROOT_CFG} declares [${rootNames}] but ${CODE_CFG} declares [${codeNames}].`,
    `Add the missing server to whichever file lacks it — they must offer the same capabilities.`
  );
}

for (const name of rootNames.filter((n) => codeNames.includes(n))) {
  const a = root[name];
  const b = code[name];
  if (a.command !== b.command || JSON.stringify(a.args) !== JSON.stringify(b.args)) {
    fail(
      'M1',
      `server "${name}" has a different entry point in the two configs: ` +
        `${a.command} ${(a.args ?? []).join(' ')} vs ${b.command} ${(b.args ?? []).join(' ')}.`,
      'Make the command and args identical. Only ${env:} vs ${} in `env` may differ.'
    );
  }
}

const KNOWN_LAUNCHERS = new Set(['node', 'npx', 'pnpm', 'bash', 'python3', 'uvx', 'docker']);

for (const [name, cfg] of Object.entries(root)) {
  if (!KNOWN_LAUNCHERS.has(cfg.command)) {
    fail(
      'M2',
      `server "${name}" launches with "${cfg.command}", which is not a known launcher.`,
      `Use one of: ${[...KNOWN_LAUNCHERS].join(', ')}.`
    );
  }
  for (const arg of cfg.args ?? []) {
    if (!arg.endsWith('.mjs') && !arg.endsWith('.js')) continue;
    if (!fs.existsSync(path.join(REPO, arg))) {
      fail(
        'M2',
        `server "${name}" points at ${arg}, which does not exist.`,
        `Restore it, or fix the path in ${ROOT_CFG} and ${CODE_CFG}.`
      );
    }
  }
}

const { scripts } = readJson('package.json');
const tools = deriveTools();

if (tools.length === 0) fail('M3', 'the server derives no tools at all.', 'Check deriveTools().');

for (const tool of tools) {
  const props = tool.inputSchema?.properties ?? {};
  for (const [prop, schema] of Object.entries(props)) {
    if (!Array.isArray(schema.enum)) continue;
    if (schema.enum.length === 0) {
      fail(
        'M3',
        `tool "${tool.name}" derives an EMPTY enum for "${prop}".`,
        'A tool nobody can call. Check the derivation rule.'
      );
    }
    // `run_tests` enumerates workspaces, not root scripts; `<all>` is its escape.
    if (tool.name === 'run_tests') continue;
    for (const value of schema.enum) {
      if (!(value in scripts)) {
        fail(
          'M3',
          `tool "${tool.name}" offers "${value}", which is not a script in package.json.`,
          'Either restore the script or fix the derivation rule in scripts/mcp/mcp-server.mjs.'
        );
      }
    }
  }
}

const prompts = derivePrompts();
const skillDirs = fs.existsSync(path.join(REPO, '.agents/skills'))
  ? fs
      .readdirSync(path.join(REPO, '.agents/skills'))
      .filter((d) => fs.existsSync(path.join(REPO, '.agents/skills', d, 'SKILL.md')))
  : [];

// A zero count must fail: `derivePrompts()` and `skillDirs` both return [] for a missing directory.
if (prompts.length === 0) {
  fail(
    'M4',
    'no skills became prompts — .agents/skills/ is missing or empty.',
    'If the skills moved, repoint derivePrompts() in scripts/mcp/mcp-server.mjs and skillDirs here. Both read the path independently, so both must change.'
  );
}

if (prompts.length !== skillDirs.length) {
  const missed = skillDirs.filter((d) => !prompts.some((p) => p.name === d));
  fail(
    'M4',
    `${skillDirs.length} skills on disk but only ${prompts.length} became prompts; unparsed: [${missed}].`,
    'A SKILL.md whose YAML front-matter does not parse. Check its `---` fences.'
  );
}

for (const p of prompts) {
  if (!fs.existsSync(path.join(REPO, p.file))) {
    fail('M4', `prompt "${p.name}" names ${p.file}, which does not exist.`, 'Stale derivation.');
  }
  if (!p.description) {
    fail(
      'M4',
      `skill "${p.name}" has no description.`,
      `Add a \`description:\` to ${p.file}'s front-matter — it is what a harness shows the user.`
    );
  }
  if (!p.body) {
    fail(
      'M4',
      `skill "${p.name}" has an empty body.`,
      `${p.file} is front-matter and nothing else.`
    );
  }
}

const DESTRUCTIVE =
  /^(reset:|deploy(:|$)|db:migrate:(staging|production)$|db:rollback$|maintenance)/;

for (const tool of tools) {
  for (const schema of Object.values(tool.inputSchema?.properties ?? {})) {
    for (const value of schema.enum ?? []) {
      // A `:check` script is read-only by convention, so the suffix is the exemption.
      if (value.endsWith(':check')) continue;
      if (DESTRUCTIVE.test(value)) {
        fail(
          'M5',
          `tool "${tool.name}" exposes "${value}", which can destroy an environment.`,
          'Narrow the derivation rule in scripts/mcp/mcp-server.mjs. An MCP tool is callable without a human in the loop.'
        );
      }
    }
  }
}

// Each SKILL.md with a shared routing table carries the same one, and every skill is listed.
// The exempt skills are derived (a routing section holding a table), not listed by hand.
const ROUTING_HEADING = '## When to Use This vs Other Skills';

function routingTable(file) {
  const text = fs.readFileSync(path.join(REPO, file), 'utf8');
  const start = text.indexOf(ROUTING_HEADING);
  if (start === -1) return null;
  const after = text.slice(start + ROUTING_HEADING.length);
  const end = after.search(/\n## /);
  const section = end === -1 ? after : after.slice(0, end);
  const rows = section
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('|'));
  return rows.length === 0 ? null : rows.join('\n');
}

const routed = skillDirs
  .map((dir) => ({ dir, table: routingTable(`.agents/skills/${dir}/SKILL.md`) }))
  .filter((s) => s.table !== null);

if (routed.length > 0) {
  const [reference, ...others] = routed;
  for (const skill of others) {
    if (skill.table !== reference.table) {
      fail(
        'M6',
        `.agents/skills/${skill.dir}/SKILL.md's routing table differs from ${reference.dir}'s.`,
        'The table is shared verbatim across every skill that carries one. Copy it, do not edit one copy.'
      );
      break;
    }
  }

  // Both directions are checked: a skill with no row, and a row naming a removed skill, each fail.
  const routedNames = reference.table
    .split('\n')
    .map((row) => row.split('|')[2]?.trim() ?? '')
    .map((cell) => /^`([a-z0-9-]+)`$/.exec(cell)?.[1])
    .filter((name) => name !== undefined && name !== null);

  for (const dir of skillDirs) {
    if (!routedNames.includes(dir)) {
      fail(
        'M6',
        `skill "${dir}" exists but no routing-table row names it.`,
        `Add a row to the shared table in all ${routed.length} skill(s) that carry it.`
      );
    }
  }
  for (const name of routedNames) {
    if (!skillDirs.includes(name)) {
      fail(
        'M6',
        `the routing table routes to "${name}", which is not a skill on disk.`,
        `Either .agents/skills/${name}/SKILL.md was deleted and the row survived, or the row has a typo.`
      );
    }
  }
}

/*
 * A tool takes a `cwd` and refuses a tree outside this repository without running, so a foreign
 * checkout never gets a confident answer about the wrong tree. Each tool runs through a recorder.
 */
{
  for (const t of tools.filter((x) => x.inputSchema?.properties?.cwd?.type !== 'string')) {
    fail(
      'M9',
      `tool "${t.name}" takes no \`cwd\`, so it can only answer for the tree the server started in.`,
      'Add `cwd: CWD_PROP` to its inputSchema in scripts/mcp/mcp-server.mjs.'
    );
  }

  const foreign = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-check-'));
  try {
    const ran = [];
    const recorded = tools.map((t) => ({
      ...t,
      run: () => (ran.push(t.name), { content: [{ type: 'text', text: '' }] }),
    }));
    const call = (cwd, name, args) =>
      handle(
        { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
        { version: '0', prompts: [], tools: recorded, cwd }
      ).result;
    const want = `answered for: ${fs.realpathSync(REPO)}`;

    for (const { name } of tools) {
      for (const [how, cwd, args] of [
        ['launched in', foreign, {}],
        ['passed cwd', REPO, { cwd: foreign }],
      ]) {
        const r = call(cwd, name, args);
        if (r.isError !== true || !r.content?.[0]?.text?.includes(foreign)) {
          fail(
            'M9',
            `tool "${name}" ${how} ${foreign} did not refuse and name that directory.`,
            'resolveTree() in scripts/mcp/mcp-server.mjs must refuse a tree outside this repository.'
          );
        }
      }
      const first = call(REPO, name, {}).content?.[0]?.text?.split('\n')[0];
      if (first !== want) {
        fail(
          'M9',
          `tool "${name}" answered from this tree with "${first}", not "${want}".`,
          'Every answer must lead with the tree it answered for — see answeredFor().'
        );
      }
    }
    if (ran.length !== tools.length) {
      fail(
        'M9',
        `${ran.length} tool runs for ${tools.length} permitted calls: a refused call still ran.`,
        'handle() must resolve the tree before calling tool.run().'
      );
    }

    // A name this tree does not declare is refused by the real tool, before pnpm runs.
    const absent = { run_oracle: 'mcp-check-absent:check', run_generator: 'gen:mcp-check-absent' };
    for (const tool of tools) {
      const props = Object.entries(tool.inputSchema?.properties ?? {});
      const prop = props.find(([, schema]) => schema.enum)?.[0];
      if (!prop) continue;
      const value = absent[tool.name] ?? '@mcp-check/absent';
      const params = { name: tool.name, arguments: { [prop]: value } };
      let res;
      try {
        res = handle(
          { jsonrpc: '2.0', id: 1, method: 'tools/call', params },
          { version: '0', prompts: [], tools, cwd: REPO }
        ).result;
      } catch (err) {
        res = { content: [{ type: 'text', text: `threw: ${err.message}` }] };
      }
      const text = (res?.content ?? []).map((c) => c.text).join('\n');
      const named = text.includes(fs.realpathSync(REPO));
      if (res?.isError !== true || !/\nRefused: /.test(text) || !named || text.includes('$ pnpm')) {
        fail(
          'M9',
          `tool "${tool.name}" given ${prop} "${value}", which this tree does not declare, ` +
            'did not refuse naming the tree before running pnpm.',
          'admit() in scripts/mcp/mcp-server.mjs must check a name against the target tree.'
        );
      }
    }
  } finally {
    fs.rmSync(foreign, { recursive: true, force: true });
  }
}

const ZED_CFG = '.zed/settings.json';
const zedProblems = zedDrift(
  root,
  fs.existsSync(path.join(REPO, ZED_CFG)) ? fs.readFileSync(path.join(REPO, ZED_CFG), 'utf8') : null
);
for (const problem of zedProblems) {
  fail(
    'M11',
    `${ZED_CFG}: ${problem}`,
    `Make \`context_servers\` carry each ${ROOT_CFG} server with the same command and args.`
  );
}

if (failures.length === 0) {
  const counts = tools
    .map((t) => {
      const n = Object.values(t.inputSchema?.properties ?? {}).find((s) => s.enum)?.enum.length;
      return n ? `${t.name}(${n})` : t.name;
    })
    .join(', ');
  console.log(
    `✓ mcp:check — ${rootNames.length} servers, ${tools.length} tools [${counts}], ${prompts.length} prompts`
  );
  process.exit(0);
}

console.error(`✗ mcp:check — ${failures.length} problem(s)\n`);
for (const f of failures) {
  console.error(`  [${f.id}] ${f.msg}`);
  console.error(`         fix: ${f.fix}\n`);
}
process.exit(1);
