#!/usr/bin/env node
/**
 * MCP server for this repository's oracles, generators and tests, for any MCP harness.
 * Tools and prompts are derived, not listed: a hand-kept list would fail silently on a rename.
 * `pnpm run mcp:check` re-proves the derivation on every push.
 */

/**
 * `tools/call` spawns `pnpm run <script>` and nothing else. The derivation admits only `*:check`,
 * `gen:*` and workspace `test`, so `reset:*`, `deploy` and `provision:*` are unreachable here.
 */

/**
 * Every tool takes an optional `cwd`, the worktree its call is answered from. A tree that shares
 * no git common dir is refused, and each answer's first line names the tree it came from.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { workspaceRoots } from '../lib/workspace-roots.mjs';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Output cap. A `test:workers` run can emit megabytes; a tool result is context. */
const MAX_OUTPUT = 64 * 1024;
const DEFAULT_TIMEOUT_MS = 15 * 60 * 1000;

const CWD_PROP = {
  type: 'string',
  description:
    'Absolute path of the worktree to answer for — pass your working directory. Omitted, the ' +
    'server answers for the worktree it was launched in, and refuses if that is not one of this ' +
    "repository's. The answer's first line names the tree it answered for.",
};

const LISTED =
  ' Listed from the tree the server started in; a call is checked against the tree it targets, ' +
  'so a name only that tree declares runs too, and one it lacks is refused.';

const readJson = (rel, root = REPO) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));

/** The root scripts `top` declares; throws when its package.json cannot be read. */
const scriptsIn = (top) => readJson('package.json', top).scripts ?? {};

/* ── derivation ───────────────────────────────────────────────────────────── */

/** Every root script ending in `:check`, plus `check:product-wiring`: the repo's hard gates. */
export function deriveOracles(scripts) {
  return Object.keys(scripts)
    .filter((s) => s.endsWith(':check') || s === 'check:product-wiring')
    .sort();
}

/** The scaffolder writes a new product from a spec a person chooses, so no tool runs it. */
const SCAFFOLDERS = new Set(['gen:product']);

/** Every `gen:*` that is not a check and regenerates committed files from the tree. */
export function deriveGenerators(scripts) {
  return Object.keys(scripts)
    .filter((s) => s.startsWith('gen:') && !s.endsWith(':check') && !SCAFFOLDERS.has(s))
    .sort();
}

/** Every workspace that declares a `test` script; a literal root such as `scripts` is itself. */
export function deriveWorkspaces(repo = REPO) {
  const names = [];
  for (const dir of workspaceRoots(repo)) {
    const pkg = path.join(repo, dir, 'package.json');
    if (!fs.existsSync(pkg)) continue;
    const { name, scripts } = JSON.parse(fs.readFileSync(pkg, 'utf8'));
    if (name && scripts?.test) names.push(name);
  }
  return names.sort();
}

/** Skills: one MCP prompt per `.agents/skills/<name>/SKILL.md`. */
export function derivePrompts() {
  const dir = path.join(REPO, '.agents', 'skills');
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir).sort()) {
    const file = path.join(dir, name, 'SKILL.md');
    if (!fs.existsSync(file)) continue;
    const src = fs.readFileSync(file, 'utf8');
    const fm = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(src);
    if (!fm) continue;
    // Front-matter is name, description and allowed-tools only, so no YAML dependency is needed.
    const desc = /^description:\s*(?:>-?\s*\n((?:\s{2,}.*\n?)*)|(.*))/m.exec(fm[1]);
    const description = (desc?.[1] ?? desc?.[2] ?? '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .join(' ');
    out.push({ name, description, body: fm[2].trim(), file: `.agents/skills/${name}/SKILL.md` });
  }
  return out;
}

/**
 * The tools, with enums listed from `repo`; `tools/list` is fixed for a session. Each run
 * re-derives its names from the target tree (`admit`).
 */
export function deriveTools(repo = REPO) {
  const scripts = scriptsIn(repo);
  const oracles = deriveOracles(scripts);
  const generators = deriveGenerators(scripts);
  const workspaces = deriveWorkspaces(repo);

  const manifest = (top) => path.join(top, 'package.json');
  const gate = (what, source, derive, advertised, run) => (name, top) => {
    const { refusal, allowed } = admit(name, { top, repo, what, source, derive, advertised });
    return refusal ?? run(name, allowed, top);
  };
  const runOracle = gate(
    'oracle',
    manifest,
    (t) => deriveOracles(scriptsIn(t)),
    oracles,
    runScript
  );
  const runGenerator = gate(
    'generator',
    manifest,
    (t) => deriveGenerators(scriptsIn(t)),
    generators,
    runScript
  );
  const runSuite = gate(
    'test workspace',
    (top) => path.join(top, 'pnpm-workspace.yaml'),
    deriveWorkspaces,
    workspaces,
    runFiltered
  );
  const testIn = (s) => ('test' in s ? ['test'] : []);
  const runAll = gate(
    'root script',
    manifest,
    (t) => testIn(scriptsIn(t)),
    testIn(scripts),
    runScript
  );

  return [
    {
      name: 'run_oracle',
      description:
        "Run one of this repository's executable oracles — deterministic, offline checks that each " +
        'catch a specific way this codebase has broken before (documentation rot, design-token drift, ' +
        'KV-namespace bleed, deploy ordering, …). Every one of these is a hard gate in CI. Prefer ' +
        'running the specific oracle for what you changed over running the whole test suite.',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string', enum: oracles, description: `Which oracle to run.${LISTED}` },
          cwd: CWD_PROP,
        },
        required: ['name'],
        additionalProperties: false,
      },
      run: (args, top) => runOracle(args.name, top),
    },
    {
      name: 'run_generator',
      description:
        'Regenerate a committed artefact (topology, SPA headers, app icons, chart fixtures, …). ' +
        'WRITES FILES. Each generator has a matching `:check` oracle; when that oracle fails, the fix ' +
        'is almost always to run the generator here and commit the result rather than hand-edit.',
      inputSchema: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            enum: generators,
            description: `Which generator to run.${LISTED}`,
          },
          cwd: CWD_PROP,
        },
        required: ['name'],
        additionalProperties: false,
      },
      run: (args, top) => runGenerator(args.name, top),
    },
    {
      name: 'run_tests',
      description:
        "Run one workspace's `test` (vitest), or the whole repo. Scope this to the workspace you " +
        'changed: the full run is minutes, a single workspace is seconds.',
      inputSchema: {
        type: 'object',
        properties: {
          workspace: {
            type: 'string',
            enum: ['<all>', ...workspaces],
            description:
              'Workspace package name, or "<all>" for the full root `pnpm test` chain.' + LISTED,
          },
          cwd: CWD_PROP,
        },
        required: ['workspace'],
        additionalProperties: false,
      },
      run: (args, top) =>
        args.workspace === '<all>' ? runAll('test', top) : runSuite(args.workspace, top),
    },
    {
      name: 'repo_state',
      description:
        'Report where you are working and whether it is safe to edit: whether this is the SHARED main ' +
        'checkout (whose branch can change under you mid-session), whether this worktree has been ' +
        'provisioned with `pnpm run worktree:init` (an unprovisioned one has no local secrets, no ' +
        'node_modules and NO GIT HOOKS, so commits run zero checks), which worktree currently ' +
        'holds the dev ports, and what the last completed session cost — its batching factor and ' +
        'context p50, the number batching independent calls into one message divides the bill by. ' +
        'Read-only; call it before your first edit.',
      inputSchema: { type: 'object', properties: { cwd: CWD_PROP }, additionalProperties: false },
      run: (_args, top) => runRepoState(top),
    },
  ];
}

const realpath = (p) => {
  try {
    return fs.realpathSync.native(p);
  } catch {
    return null;
  }
};

// A `GIT_DIR` inherited from a hook would override `-C` and answer for the hook's repo.
const GIT_ENV = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))
);

function git(dir, ...args) {
  const r = spawnSync('git', ['-C', dir, ...args], {
    encoding: 'utf8',
    timeout: 10_000,
    env: GIT_ENV,
  });
  return r.status === 0 ? r.stdout.trim() : null;
}

/** The top of the worktree holding `dir` and the common git dir it shares, or null. */
function worktreeOf(dir) {
  const out = git(
    dir,
    'rev-parse',
    '--path-format=absolute',
    '--show-toplevel',
    '--git-common-dir'
  );
  const [top, common] = (out ?? '').split('\n');
  return top && common ? { top, common: realpath(common) ?? common } : null;
}

/**
 * The main worktree, then each linked one's `gitdir`, read from disk: `git worktree list`
 * stats every tree, which is slow on a 9p mount.
 */
function worktreesOf(common) {
  const main = path.basename(common) === '.git' ? [path.dirname(common)] : [];
  const dir = path.join(common, 'worktrees');
  const linked = (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
    .map((n) => {
      try {
        return path.dirname(fs.readFileSync(path.join(dir, n, 'gitdir'), 'utf8').trim());
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort();
  return [...main, ...linked];
}

const homes = new Map();

/**
 * The tree a call answers for: `{ top }`, or `{ refusal }` naming the trees it can speak for.
 */
export function resolveTree(requested, { launchCwd = process.cwd(), repo = REPO } = {}) {
  // The server's own tree cannot move under it, so it is asked once per process.
  if (!homes.has(repo)) homes.set(repo, worktreeOf(repo));
  const home = homes.get(repo);
  const refuse = (why) => {
    const trees = home ? worktreesOf(home.common) : [repo];
    const shown = trees.slice(0, 12).map((t) => `  ${t}`);
    if (trees.length > shown.length) shown.push(`  … and ${trees.length - shown.length} more`);
    return {
      refusal:
        `Refused: ${why}\nThis server (${repo}) speaks only for a worktree of its own ` +
        `repository:\n${shown.join('\n')}\nPass \`cwd\`: the absolute path of your worktree.`,
    };
  };

  if (requested !== undefined) {
    if (typeof requested !== 'string' || !path.isAbsolute(requested)) {
      return refuse(`cwd must be an absolute path; got ${JSON.stringify(requested)}.`);
    }
    if (!fs.statSync(requested, { throwIfNoEntry: false })?.isDirectory()) {
      return refuse(`cwd ${requested} is not a directory.`);
    }
  }
  const dir = requested ?? launchCwd;
  const where =
    requested === undefined
      ? `no cwd was given, and the server was launched in ${dir}, which is not`
      : `cwd ${dir} is not`;

  if (!home) {
    // No git at all: the only tree this copy can vouch for is the one it is in.
    const root = realpath(repo);
    const at = realpath(dir) ?? '';
    const inside = at === root || at.startsWith(`${root}${path.sep}`);
    return inside ? { top: root } : refuse(`${where} inside ${repo}.`);
  }
  const tree = worktreeOf(dir);
  if (!tree || tree.common !== home.common) {
    return refuse(`${where} inside a worktree of this repository.`);
  }
  return { top: tree.top };
}

/** Prefix a tool's answer with the tree it answered for. */
function answeredFor(out, top) {
  const line = `answered for: ${top}`;
  const [first, ...rest] = out.content ?? [];
  const content =
    first?.type === 'text'
      ? [{ ...first, text: `${line}\n${first.text}` }, ...rest]
      : [{ type: 'text', text: line }, ...(out.content ?? [])];
  return { ...out, content };
}

const refused = (why) => ({ content: [{ type: 'text', text: `Refused: ${why}` }], isError: true });

/**
 * Judges a name against the tree a call targets, read on arrival, by the rule that built the enum.
 * The rule is the boundary, not the enum: a target adds only names of the shapes it selects.
 * Returns `{ allowed }` or `{ refusal }`.
 */
function admit(name, { top, repo, what, source, derive, advertised }) {
  const from = source(top);
  let allowed;
  try {
    allowed = derive(top);
  } catch (err) {
    return { refusal: refused(`cannot read ${from}: ${err.message}`) };
  }
  if (typeof name === 'string' && allowed.includes(name)) return { allowed };
  const lines = [`${from} declares no ${what} ${JSON.stringify(name ?? null)}.`];
  if (advertised.includes(name)) {
    lines.push(
      `This server's tool list offers it because that list is read from ${repo} at start; ` +
        'a call is checked against the tree it targets.'
    );
  }
  lines.push(`Declared in ${top}: ${allowed.join(', ') || '(none)'}`);
  return { refusal: refused(lines.join('\n')) };
}

function truncate(s) {
  if (s.length <= MAX_OUTPUT) return s;
  return `${s.slice(0, MAX_OUTPUT)}\n\n[... truncated at ${MAX_OUTPUT} bytes ...]`;
}

function result(r, label) {
  const body = truncate(`${r.stdout ?? ''}${r.stderr ?? ''}`.trim() || '(no output)');
  const failed = r.status !== 0;
  return {
    content: [{ type: 'text', text: `$ ${label}\nexit ${r.status ?? 'null'}\n\n${body}` }],
    isError: failed,
  };
}

/** The one place a child process is spawned from a caller-supplied name. */
function runScript(name, allowed, top) {
  if (!allowed.includes(name)) throw new Error(`unknown script: ${name}`);
  const r = spawnSync('pnpm', ['run', name], {
    cwd: top,
    encoding: 'utf8',
    timeout: DEFAULT_TIMEOUT_MS,
    maxBuffer: 32 * 1024 * 1024,
  });
  return result(r, `pnpm run ${name}`);
}

function runFiltered(workspace, allowed, top) {
  if (!allowed.includes(workspace)) throw new Error(`unknown workspace: ${workspace}`);
  const r = spawnSync('pnpm', ['--filter', workspace, 'run', 'test'], {
    cwd: top,
    encoding: 'utf8',
    timeout: DEFAULT_TIMEOUT_MS,
    maxBuffer: 32 * 1024 * 1024,
  });
  return result(r, `pnpm --filter ${workspace} run test`);
}

function runRepoState(top) {
  // The tree's own copy runs its SessionStart hook, so only `top`'s copy reports currency.
  const own = path.join(top, 'scripts', 'dev', 'session-context.sh');
  const script = fs.existsSync(own) ? own : path.join(REPO, 'scripts', 'dev', 'session-context.sh');
  const r = spawnSync('bash', [script], {
    cwd: top,
    encoding: 'utf8',
    timeout: 30_000,
  });
  // Unwrap the `additionalContext` envelope so other harnesses get the prose.
  let text = (r.stdout ?? '').trim();
  try {
    const parsed = JSON.parse(text);
    text = parsed?.hookSpecificOutput?.additionalContext ?? text;
  } catch {
    /* not JSON — the raw output is already what we want */
  }
  return { content: [{ type: 'text', text: text || '(no state reported)' }] };
}

const PROTOCOL_FALLBACK = '2024-11-05';

export function handle(msg, ctx) {
  const { method, params, id } = msg;
  const reply = (r) => ({ jsonrpc: '2.0', id, result: r });
  // No method: a response, to a request this server never sends. Answering it would invite a loop.
  if (method === undefined) return null;

  switch (method) {
    case 'initialize': {
      const asked = params?.protocolVersion;
      return reply({
        protocolVersion: /^\d{4}-\d{2}-\d{2}$/.test(asked ?? '') ? asked : PROTOCOL_FALLBACK,
        capabilities: { tools: {}, prompts: {} },
        serverInfo: { name: 'prequel', version: ctx.version },
      });
    }
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({
        tools: ctx.tools.map(({ name, description, inputSchema }) => ({
          name,
          description,
          inputSchema,
        })),
      });
    case 'tools/call': {
      const tool = ctx.tools.find((t) => t.name === params?.name);
      if (!tool) throw Object.assign(new Error(`unknown tool: ${params?.name}`), { code: -32602 });
      const { cwd, ...args } = params?.arguments ?? {};
      const tree = resolveTree(cwd, { launchCwd: ctx.cwd ?? process.cwd(), repo: ctx.repo });
      if (tree.refusal)
        return reply({ content: [{ type: 'text', text: tree.refusal }], isError: true });
      return reply(answeredFor(tool.run(args, tree.top), tree.top));
    }
    case 'prompts/list':
      return reply({
        prompts: ctx.prompts.map(({ name, description }) => ({
          name,
          description,
          arguments: [],
        })),
      });
    case 'prompts/get': {
      const p = ctx.prompts.find((x) => x.name === params?.name);
      if (!p) throw Object.assign(new Error(`unknown prompt: ${params?.name}`), { code: -32602 });
      return reply({
        description: p.description,
        messages: [{ role: 'user', content: { type: 'text', text: p.body } }],
      });
    }
    default:
      throw Object.assign(new Error(`method not found: ${method}`), { code: -32601 });
  }
}

function main() {
  const ctx = {
    version: readJson('package.json').version ?? '0.0.0',
    tools: deriveTools(),
    prompts: derivePrompts(),
  };

  let buffer = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;

      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } });
        continue;
      }
      // Reading `msg.id` off `null` would throw and end the whole session.
      if (msg === null || typeof msg !== 'object' || Array.isArray(msg)) {
        write({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'invalid request' } });
        continue;
      }
      // A notification has no id and takes no response, per JSON-RPC.
      if (msg.id === undefined) continue;

      try {
        const out = handle(msg, ctx);
        if (out) write(out);
      } catch (err) {
        write({
          jsonrpc: '2.0',
          id: msg.id ?? null,
          error: { code: err.code ?? -32603, message: err.message },
        });
      }
    }
  });
  process.stdin.on('end', () => process.exit(0));
}

function write(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
