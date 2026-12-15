import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

import {
  REPO,
  deriveGenerators,
  deriveOracles,
  derivePrompts,
  deriveTools,
  deriveWorkspaces,
  handle,
  resolveTree,
} from '../mcp-server.mjs';

/**
 * The MCP server's derivation rules, which nothing exercised before this file.
 *
 * AGENTS.md makes a safety claim about this module — that the destructive
 * scripts are unreachable over MCP "by construction rather than by a deny-list
 * someone has to remember to extend". That claim rests entirely on the two
 * filters below, and until now it was asserted in prose and checked by nothing
 * in this workspace. `check-mcp.mjs`'s M5 guards the rules from widening; these
 * tests guard what the rules admit.
 */

const rootScripts = () => JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8')).scripts;

describe('deriveOracles', () => {
  it('selects every `*:check` plus `check:product-wiring`, and sorts', () => {
    const picked = deriveOracles({
      'docs:check': 'x',
      'check:product-wiring': 'x',
      'tokens:check': 'x',
      build: 'x',
      'gen:skills': 'x',
    });
    expect(picked).toEqual(['check:product-wiring', 'docs:check', 'tokens:check']);
  });

  it('admits no destructive script, against the real root manifest', () => {
    // The families AGENTS.md lists as unreachable by construction.
    const destructive = /^(reset:|deploy$|deploy:|db:migrate:|db:rollback|maintenance)/;
    const admitted = deriveOracles(rootScripts());

    expect(admitted.length).toBeGreaterThan(20); // it really is deriving, not returning []
    expect(admitted.filter((s) => destructive.test(s))).toEqual([]);
  });

  it('admits `stack:check`, which probes live processes read-only and exits 0 with nothing up', () => {
    expect(deriveOracles(rootScripts())).toContain('stack:check');
  });

  it('would admit a destructive script renamed to `:check`, which is why the convention is load-bearing', () => {
    // The name is the whole test: a script that mutates must never be named `*:check`.
    expect(deriveOracles({ 'runner:check': 'gh variable set …' })).toEqual(['runner:check']);
  });
});

describe('deriveGenerators', () => {
  it('takes `gen:*` and excludes a generator that is itself a check', () => {
    expect(
      deriveGenerators({ 'gen:skills': 'x', 'gen:product:check': 'x', 'docs:check': 'x' })
    ).toEqual(['gen:skills']);
  });

  it('leaves out the product scaffolder, which writes from a spec a person chooses', () => {
    expect(
      deriveGenerators({
        'gen:skills': 'node scripts/gen/gen-skill-stubs.mjs',
        'gen:product': 'node scripts/gen/gen-product.mjs',
      })
    ).toEqual(['gen:skills']);
    const real = deriveGenerators(rootScripts());
    expect(real).not.toContain('gen:product');
    expect(real).toContain('gen:topology');
  });

  it('never overlaps the oracle list, against the real root manifest', () => {
    const scripts = rootScripts();
    const overlap = deriveGenerators(scripts).filter((g) => deriveOracles(scripts).includes(g));
    expect(overlap).toEqual([]);
  });
});

describe('deriveWorkspaces', () => {
  const names = deriveWorkspaces();

  it('includes `@scripts/toolkit`, so this workspace is reachable over MCP too', () => {
    expect(names).toContain('@scripts/toolkit');
  });

  it('is sorted and free of duplicates', () => {
    expect(names).toEqual([...new Set(names)].sort());
  });
});

describe('deriveTools', () => {
  const tools = deriveTools();
  const byName = new Map(tools.map((t) => [t.name, t]));

  it('offers the four documented tools', () => {
    expect([...byName.keys()].sort()).toEqual(
      ['repo_state', 'run_generator', 'run_oracle', 'run_tests'].sort()
    );
  });

  it('bounds `run_oracle` by an enum rather than free text', () => {
    const schema = byName.get('run_oracle').inputSchema;
    const enumerated = schema.properties?.name?.enum;
    expect(Array.isArray(enumerated)).toBe(true);
    expect(enumerated).toEqual(deriveOracles(rootScripts()));
  });

  it('lets every tool be pointed at a tree, so no tool answers for one it was not asked about', () => {
    for (const tool of tools) {
      expect(tool.inputSchema.properties?.cwd?.type, tool.name).toBe('string');
      expect(tool.inputSchema.required ?? [], tool.name).not.toContain('cwd');
    }
  });

  it('offers `<all>` plus every test-bearing workspace to `run_tests`', () => {
    const enumerated = byName.get('run_tests').inputSchema.properties?.workspace?.enum;
    expect(enumerated).toContain('<all>');
    expect(enumerated).toContain('@scripts/toolkit');
  });
});

describe('derivePrompts', () => {
  it('reads one prompt per skill, each with a description a harness can route on', () => {
    const prompts = derivePrompts();
    expect(prompts.length).toBeGreaterThan(0);
    for (const p of prompts) {
      expect(p.name).toMatch(/^[a-z0-9-]+$/);
      expect(p.description.length).toBeGreaterThan(0);
      expect(p.body.length).toBeGreaterThan(0);
      expect(p.file).toBe(`.agents/skills/${p.name}/SKILL.md`);
    }
  });
});

describe('handle', () => {
  const ctx = { version: '1.0.0', tools: [], prompts: [] };

  it('echoes a well-formed protocolVersion and falls back on anything else', () => {
    expect(
      handle(
        { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2026-01-01' } },
        ctx
      ).result.protocolVersion
    ).toBe('2026-01-01');
    const fallback = handle(
      { jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: 'latest' } },
      ctx
    ).result.protocolVersion;
    expect(fallback).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(fallback).not.toBe('latest');
  });

  it('answers ping with an empty result and carries the id back', () => {
    expect(handle({ jsonrpc: '2.0', id: 7, method: 'ping' }, ctx)).toEqual({
      jsonrpc: '2.0',
      id: 7,
      result: {},
    });
  });

  it('refuses an unknown method with -32601 and an unknown tool with -32602', () => {
    expect(() => handle({ jsonrpc: '2.0', id: 3, method: 'nope' }, ctx)).toThrowError(
      expect.objectContaining({ code: -32601 })
    );
    expect(() =>
      handle({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'nope' } }, ctx)
    ).toThrowError(expect.objectContaining({ code: -32602 }));
  });

  it('reaches a tool only through the list it was given — the enum is the boundary', () => {
    let ran = 0;
    const withTool = {
      ...ctx,
      cwd: REPO,
      tools: [
        {
          name: 'run_oracle',
          description: '',
          inputSchema: {},
          run: () => (ran++, { content: [{ type: 'text', text: 'ok' }] }),
        },
      ],
    };
    expect(
      handle(
        { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'run_oracle' } },
        withTool
      ).result.content[0].text
    ).toMatch(/ok$/);
    expect(ran).toBe(1);
    expect(() =>
      handle(
        { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'reset:local' } },
        withTool
      )
    ).toThrowError(expect.objectContaining({ code: -32602 }));
    expect(ran).toBe(1);
  });
});

/**
 * Tools run at the caller's tree, not at `REPO`. A throwaway repository with one linked
 * worktree stands in for this one, so nothing touches the shared `.git`; `GIT_*` is dropped
 * because a pre-commit hook's `GIT_DIR` would point these commands at the real repository.
 */
const gitEnv = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))
);
const git = (cwd, ...args) =>
  execFileSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.hooksPath=/dev/null', ...args],
    { cwd, encoding: 'utf8', env: gitEnv, stdio: ['ignore', 'pipe', 'pipe'] }
  ).trim();

describe('resolveTree', () => {
  let scratch, repo, sibling, foreign, plain;

  beforeAll(() => {
    scratch = realpathSync(mkdtempSync(join(tmpdir(), 'mcp-tree-')));
    repo = join(scratch, 'repo');
    sibling = join(scratch, 'sibling');
    foreign = join(scratch, 'foreign');
    plain = join(scratch, 'plain');
    for (const dir of [repo, foreign, plain]) mkdirSync(dir);
    for (const dir of [repo, foreign]) {
      git(dir, 'init', '-q');
      git(dir, 'commit', '-q', '--allow-empty', '-m', 'init');
    }
    mkdirSync(join(repo, 'sub'));
    git(repo, 'worktree', 'add', '-q', '-b', 'side', sibling);
  });
  afterAll(() => rmSync(scratch, { recursive: true, force: true }));

  it('answers for the tree the server was launched in when no cwd is given', () => {
    expect(resolveTree(undefined, { launchCwd: join(repo, 'sub'), repo })).toEqual({ top: repo });
  });

  it("answers for a sibling worktree — the caller's — when cwd names it, or a directory in it", () => {
    expect(resolveTree(sibling, { launchCwd: repo, repo })).toEqual({ top: sibling });
    expect(resolveTree(sibling, { launchCwd: plain, repo })).toEqual({ top: sibling });
  });

  it('answers for the launch tree when that is a sibling worktree of the one holding the script', () => {
    expect(resolveTree(undefined, { launchCwd: sibling, repo })).toEqual({ top: sibling });
  });

  it('refuses a launch directory outside every worktree, naming it and the tree it can speak for', () => {
    const { refusal, top } = resolveTree(undefined, { launchCwd: plain, repo });
    expect(top).toBeUndefined();
    expect(refusal).toContain(plain);
    expect(refusal).toContain(repo);
    expect(refusal).toContain(sibling); // the worktrees it would answer for
    expect(refusal).toMatch(/cwd/);
  });

  it('refuses a cwd in a different repository, even one that is a git worktree', () => {
    const { refusal } = resolveTree(foreign, { launchCwd: repo, repo });
    expect(refusal).toContain(foreign);
    expect(refusal).toContain(repo);
  });

  it('refuses a relative, missing or non-string cwd rather than guessing what it is relative to', () => {
    for (const bad of ['sub', join(scratch, 'nope'), 42, '']) {
      expect(resolveTree(bad, { launchCwd: repo, repo }).refusal, String(bad)).toMatch(/cwd/);
    }
  });

  it('speaks only for itself when the script lives in no git checkout at all', () => {
    expect(resolveTree(undefined, { launchCwd: plain, repo: plain })).toEqual({ top: plain });
    expect(resolveTree(repo, { launchCwd: plain, repo: plain }).refusal).toContain(plain);
  });
});

describe('tools/call names the tree it answered for', () => {
  const call = (ctx, args) =>
    handle(
      { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'probe', arguments: args } },
      ctx
    ).result;
  const probe = (seen) => ({
    name: 'probe',
    description: '',
    inputSchema: {},
    run: (args, top) => (seen.push({ args, top }), { content: [{ type: 'text', text: 'body' }] }),
  });

  it('runs the tool at the resolved tree, strips `cwd` from its arguments, and says which tree', () => {
    const seen = [];
    const top = realpathSync(REPO);
    const res = call(
      { version: '1', prompts: [], tools: [probe(seen)], cwd: tmpdir() },
      {
        cwd: join(REPO, 'scripts'),
        x: 1,
      }
    );
    expect(seen).toEqual([{ args: { x: 1 }, top }]);
    expect(res.isError).not.toBe(true);
    expect(res.content[0].text.split('\n')[0]).toContain(top);
    expect(res.content[0].text).toMatch(/body$/);
  });

  it('refuses with isError and runs nothing when launched outside the repository with no cwd', () => {
    const seen = [];
    const res = call({ version: '1', prompts: [], tools: [probe(seen)], cwd: tmpdir() }, {});
    expect(seen).toEqual([]);
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain(tmpdir());
  });

  it('names the tree on a failing answer too — a red oracle is the answer most worth attributing', () => {
    const tool = {
      name: 'probe',
      description: '',
      inputSchema: {},
      run: () => ({ content: [{ type: 'text', text: 'exit 1' }], isError: true }),
    };
    const res = call({ version: '1', prompts: [], tools: [tool], cwd: REPO }, {});
    expect(res.isError).toBe(true);
    expect(res.content[0].text.split('\n')[0]).toContain(realpathSync(REPO));
  });
});

/**
 * The names a call may run come from the target tree, so a `cwd` call reaches the oracles that
 * tree declares. A throwaway repository stands in for the server's tree and a linked worktree
 * for the caller's; the tools spawn real `pnpm run`s there, of scripts that only echo.
 */
describe('a `cwd` call is checked against the target tree, not the server tree', () => {
  let scratch, srv, wt, broken, ctx;
  const put = (file, body) => {
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body));
  };
  const call = (tool, args) =>
    handle(
      { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } },
      ctx
    ).result;
  const text = (res) => res.content.map((c) => c.text).join('\n');

  beforeAll(() => {
    scratch = realpathSync(mkdtempSync(join(tmpdir(), 'mcp-lists-')));
    srv = join(scratch, 'srv');
    wt = join(scratch, 'wt');
    broken = join(scratch, 'broken');
    mkdirSync(srv);
    put(join(srv, 'pnpm-workspace.yaml'), 'packages:\n  - pkgs/*\n');
    put(join(srv, 'package.json'), {
      name: 'v',
      private: true,
      scripts: { 'home:check': 'echo ran-home', 'gen:home': 'echo ran-gen-home' },
    });
    put(join(srv, 'pkgs/a/package.json'), { name: '@v/a', scripts: { test: 'echo ran-a' } });
    git(srv, 'init', '-q');
    git(srv, 'add', '-A');
    git(srv, 'commit', '-q', '-m', 'srv');
    git(srv, 'worktree', 'add', '-q', '-b', 'caller', wt);
    git(srv, 'worktree', 'add', '-q', '-b', 'broken', broken);

    // The caller's tree: what it adds, what it lacks, and what must never run.
    rmSync(join(wt, 'pkgs/a'), { recursive: true });
    put(join(wt, 'package.json'), {
      name: 'v',
      private: true,
      scripts: {
        'here:check': 'echo ran-here',
        'gen:here': 'echo ran-gen-here',
        'reset:local': 'touch pwned',
        deploy: 'touch pwned',
      },
    });
    put(join(wt, 'pkgs/b/package.json'), { name: '@v/b', scripts: { test: 'echo ran-b' } });
    put(join(wt, 'pkgs/c/package.json'), { name: '@v/c', scripts: { build: 'touch pwned' } });
    put(join(broken, 'package.json'), '{ not json');

    ctx = { version: '1', prompts: [], tools: deriveTools(srv), cwd: srv, repo: srv };
  });
  afterAll(() => rmSync(scratch, { recursive: true, force: true }));

  it('advertises the lists of the tree the server was started in', () => {
    const enumOf = (name, prop) =>
      ctx.tools.find((t) => t.name === name).inputSchema.properties[prop].enum;
    expect(enumOf('run_oracle', 'name')).toEqual(['home:check']);
    expect(enumOf('run_generator', 'name')).toEqual(['gen:home']);
    expect(enumOf('run_tests', 'workspace')).toEqual(['<all>', '@v/a']);
  });

  it("runs an oracle, generator or suite that only the caller's worktree declares, there", () => {
    for (const [tool, args, want] of [
      ['run_oracle', { name: 'here:check' }, 'ran-here'],
      ['run_generator', { name: 'gen:here' }, 'ran-gen-here'],
      ['run_tests', { workspace: '@v/b' }, 'ran-b'],
    ]) {
      const res = call(tool, { ...args, cwd: wt });
      expect(res.isError, `${tool}: ${text(res)}`).toBe(false);
      expect(text(res).split('\n')[0]).toBe(`answered for: ${wt}`);
      expect(text(res)).toContain(want);
    }
  });

  it("refuses a name only the server's tree declares, naming the target tree, and spawns nothing", () => {
    for (const [tool, args, name, source] of [
      ['run_oracle', { name: 'home:check' }, 'home:check', 'package.json'],
      ['run_generator', { name: 'gen:home' }, 'gen:home', 'package.json'],
      ['run_tests', { workspace: '@v/a' }, '@v/a', 'pnpm-workspace.yaml'],
    ]) {
      const res = call(tool, { ...args, cwd: wt });
      expect(res.isError, tool).toBe(true);
      expect(text(res), tool).toMatch(/^answered for: .*\nRefused: /);
      expect(text(res), tool).toContain(name);
      expect(text(res), tool).toContain(join(wt, source));
      expect(text(res), tool).toContain(srv); // why the advertised list offered it
      expect(text(res), tool).not.toContain('$ pnpm');
    }
  });

  it('still runs a name the server tree declares when the call targets that tree', () => {
    const res = call('run_oracle', { name: 'home:check' });
    expect(res.isError).toBe(false);
    expect(text(res)).toContain('ran-home');
  });

  it('cannot be widened by the target: only `*:check`, `gen:*` and workspace `test` ever run', () => {
    for (const [tool, args] of [
      ['run_oracle', { name: 'reset:local' }],
      ['run_oracle', { name: 'deploy' }],
      ['run_generator', { name: 'reset:local' }],
      ['run_oracle', { name: 'gen:here' }], // a generator is not an oracle
      ['run_generator', { name: 'here:check' }],
      ['run_tests', { workspace: '@v/c' }], // a workspace with no `test` script
      ['run_tests', { workspace: '<all>' }], // the target declares no root `test`
      ['run_oracle', { name: 42 }],
      ['run_oracle', {}],
    ]) {
      const res = call(tool, { ...args, cwd: wt });
      expect(res.isError, `${tool} ${JSON.stringify(args)}`).toBe(true);
      expect(text(res), `${tool} ${JSON.stringify(args)}`).toMatch(/\nRefused: /);
      expect(text(res)).not.toContain('$ pnpm');
    }
    expect(existsSync(join(wt, 'pwned'))).toBe(false);
  });

  it("refuses, naming the file, when the target tree's package.json cannot be read", () => {
    const res = call('run_oracle', { name: 'home:check', cwd: broken });
    expect(res.isError).toBe(true);
    expect(text(res)).toContain(join(broken, 'package.json'));
    expect(text(res)).not.toContain('$ pnpm');
  });
});

describe('a JSON-RPC response from the client gets no reply', () => {
  const ctx = { version: '1', tools: [], prompts: [] };

  it('returns nothing for a message with an id and no method, result or error alike', () => {
    expect(handle({ jsonrpc: '2.0', id: 90, result: {} }, ctx)).toBeNull();
    expect(
      handle({ jsonrpc: '2.0', id: 91, error: { code: -32601, message: 'no' } }, ctx)
    ).toBeNull();
  });

  it('writes nothing for it on stdio, and still answers the request after it', () => {
    const out = execFileSync('node', [join(REPO, 'scripts/mcp/mcp-server.mjs')], {
      cwd: REPO,
      env: gitEnv,
      encoding: 'utf8',
      input:
        `${JSON.stringify({ jsonrpc: '2.0', id: 90, result: {} })}\n` +
        `${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' })}\n`,
    });
    expect(out.split('\n').filter(Boolean).map(JSON.parse)).toEqual([
      { jsonrpc: '2.0', id: 2, result: {} },
    ]);
  });
});

describe('a line that parses but is not a request object is an invalid request, not a crash', () => {
  it('answers -32600 for null, a number and an array, and keeps serving', () => {
    // `null` reaching `msg.id` would throw, which exits the server and ends the MCP session.
    const out = execFileSync('node', [join(REPO, 'scripts/mcp/mcp-server.mjs')], {
      cwd: REPO,
      env: gitEnv,
      encoding: 'utf8',
      input: `null\n7\n[]\n${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' })}\n`,
    });
    const invalid = {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'invalid request' },
    };
    expect(out.split('\n').filter(Boolean).map(JSON.parse)).toEqual([
      invalid,
      invalid,
      invalid,
      { jsonrpc: '2.0', id: 2, result: {} },
    ]);
  });
});
