#!/usr/bin/env node
/**
 * The agent guard: deny-only. It refuses the moves in docs/agent-safety.md#what-the-guard-refuses
 * and allows everything else, never asking. It matches text, so it stops a persuaded agent, not a
 * malicious one: a command it cannot read gets no decision.
 *
 *   node scripts/dev/agent-guard.mjs claude pre   Claude Code's PreToolUse hook (stdin: its JSON)
 *
 * OpenCode's plugin (.opencode/plugins/agent-guard.js) imports `decide` and `fromOpencode`.
 */
import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';

/** @typedef {{ kind: 'bash', command: string } | { kind: 'read' | 'edit', path: string }} Call */
/** @typedef {{ inWorktree?: boolean, branch?: string | null }} Context */

// ── secret files ────────────────────────────────────────────────────────────

const SECRET_NAME = /^\.(env|dev\.vars)(\..+)?$/;

/** A path, or a glob that could match one: `**\/.env*` names secrets, `**\/*.ts` does not. */
function namesSecret(path) {
  const name = basename(String(path));
  if (/\.example(\.|$)/.test(name)) return false;
  if (SECRET_NAME.test(name)) return true;
  return /[*?[]/.test(name) && /^\.(env|dev\.vars)/.test(name);
}

const SECRET = 'holds secrets: .env* and .dev.vars* are never read, quoted or edited by an agent';

// ── shell ───────────────────────────────────────────────────────────────────

/** Words of each simple command, quotes resolved; `&&`, `||`, `;`, `|` and newlines split. */
export function commands(line) {
  const out = [[]];
  let word = null;
  let quote = null;
  const end = () => {
    if (word !== null) out[out.length - 1].push(word);
    word = null;
  };
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === quote) quote = null;
      else if (ch === '\\' && quote === '"' && i + 1 < line.length) word += line[++i];
      else word += ch;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      word ??= '';
    } else if (ch === '\\' && i + 1 < line.length) {
      word = (word ?? '') + line[++i];
    } else if (ch === '\n' || ch === ';' || ch === '|' || ch === '&') {
      end();
      if (out[out.length - 1].length > 0) out.push([]);
    } else if (/\s/.test(ch) || ch === '>' || ch === '<') {
      end();
    } else {
      word = (word ?? '') + ch;
    }
  }
  end();
  return out.filter((words) => words.length > 0);
}

/** The words after leading `VAR=value` assignments. */
function program(words) {
  const at = words.findIndex((w) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(w));
  return at === -1 ? [] : words.slice(at);
}

/** A bundle of short flags (`-nm`, `-fu`) that contains `letter`. */
const hasShort = (flags, letter) => flags.some((f) => /^-[a-zA-Z]+$/.test(f) && f.includes(letter));

/** git's subcommand and its arguments, past `-C <dir>`, `-c <k=v>` and other global options. */
function gitArgs(words) {
  let i = 1;
  while (i < words.length && words[i].startsWith('-')) {
    i += words[i] === '-C' || words[i] === '-c' ? 2 : 1;
  }
  return { sub: words[i], args: words.slice(i + 1) };
}

const isMainRef = (ref) => /^(refs\/heads\/)?main$/.test(ref);

/** A commit's arguments without its message: `-m <msg>`, `-m<msg>`, `--message[=]<msg>`. */
function withoutMessage(args) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-m' || a === '--message' || a === '-F' || a === '--file') i++;
    else if (/^-[a-zA-Z]*m$/.test(a)) {
      out.push(a.slice(0, -1));
      i++;
    } else if (!a.startsWith('--message=')) out.push(a);
  }
  return out;
}

function judgeGit(words, ctx) {
  const { sub, args: raw } = gitArgs(words);
  const args = sub === 'commit' ? withoutMessage(raw) : raw;
  const flags = args.filter((a) => a.startsWith('-'));
  const positional = args.filter((a) => !a.startsWith('-'));

  if (sub === 'commit' || sub === 'push') {
    if (flags.includes('--no-verify') || (sub === 'commit' && hasShort(flags, 'n'))) {
      return 'skips the git hooks, the gate in front of CI: fix what they found instead';
    }
  }

  if (sub === 'push') {
    const refspecs = positional.slice(1);
    const force = flags.includes('--force') || flags.includes('--mirror') || hasShort(flags, 'f');
    if (force || refspecs.some((r) => r.startsWith('+'))) {
      return 'is a force push: use `git push --force-with-lease` on your own feature branch';
    }
    const targets = refspecs.map((r) => (r.includes(':') ? r.slice(r.indexOf(':') + 1) : r));
    if (targets.some(isMainRef) || (refspecs.length === 0 && ctx.branch === 'main')) {
      return 'pushes to main: every change reaches main through a pull request';
    }
  }

  if ((sub === 'checkout' || sub === 'switch') && ctx.inWorktree) {
    const creates = flags.some((f) => /^-[bBcC]$/.test(f) || f === '--create' || f === '--orphan');
    if (!creates && !args.includes('--') && positional.length === 1 && isMainRef(positional[0])) {
      return 'checks out main inside a worktree: cut a branch with `git switch -c <name> origin/main`';
    }
  }
  return null;
}

const WRITE_SQL = /\b(insert|update|delete|drop|alter|create|replace|truncate)\b/i;

/** wrangler's arguments, wherever it is run from: bare, `npx`, `pnpm exec`, `pnpm`. */
function wranglerArgs(words) {
  const at = words.indexOf('wrangler');
  if (at === -1) return null;
  const lead = words.slice(0, at).join(' ');
  return at === 0 || /^(npx|pnpx|bunx|yarn|pnpm( exec| dlx)?)$/.test(lead)
    ? words.slice(at + 1)
    : null;
}

function judgeWrangler(args) {
  const [a, b, c] = args.filter((w) => !w.startsWith('-'));
  const destructive =
    a === 'delete' ||
    a === 'rollback' ||
    (a === 'd1' && b === 'delete') ||
    (a === 'kv' && c === 'delete') ||
    (a === 'secret' && b === 'delete') ||
    (a === 'r2' && c === 'delete') ||
    (a === 'queues' && b === 'delete');
  if (destructive)
    return 'is destructive wrangler: it changes the shared Cloudflare account for good';

  if (a === 'd1' && b === 'execute' && args.includes('--remote')) {
    const at = args.findIndex((w) => w === '--command' || w.startsWith('--command='));
    const sql =
      at === -1 ? null : args[at].startsWith('--command=') ? args[at].slice(10) : args[at + 1];
    if (sql === null || WRITE_SQL.test(sql ?? '')) {
      return 'is destructive wrangler: a remote D1 write belongs in a migration';
    }
  }
  return null;
}

function judgeBash(line, ctx) {
  for (const raw of commands(line)) {
    const words = program(raw);
    if (words.length === 0) continue;
    const isGit = words[0] === 'git';
    // A commit message mentioning a secret file is not a read of one.
    const operands =
      isGit && gitArgs(words).sub === 'commit' ? withoutMessage(words.slice(1)) : words.slice(1);
    if (operands.some((w) => !w.startsWith('-') && namesSecret(w))) return SECRET;
    const wrangler = wranglerArgs(words);
    const verdict = (isGit && judgeGit(words, ctx)) || (wrangler && judgeWrangler(wrangler));
    if (verdict) return verdict;
  }
  return null;
}

/**
 * Why the call is refused, or null when it is allowed.
 * @param {Call} call
 * @param {Context} [ctx]
 */
export function decide(call, ctx = {}) {
  if (call.kind === 'bash') return judgeBash(call.command, ctx);
  return namesSecret(call.path) ? SECRET : null;
}

// ── harness permission rules ────────────────────────────────────────────────

/** Secret files by glob: a harness's own deny rules, so they hold even if the hook fails to run. */
export const SECRET_GLOBS = ['.env', '.env.*', '.dev.vars', '.dev.vars.*'];
/** Sign-ins a session can use but never needs to read. */
export const CREDENTIAL_PATHS = [
  '~/.config/gh/hosts.yml',
  '~/.git-credentials',
  '~/.wrangler/**',
  '~/.config/.wrangler/**',
  '~/.ssh/id_*',
  '~/.config/prequel/ai-key.env',
  '~/.local/share/prequel/ai-key.env',
  '~/.claude/.credentials.json',
  '~/.local/share/opencode/auth.json',
];

/** OpenCode's `permission` block: the last matching pattern wins, so the allows come last. */
export function openCodePermission() {
  const rules = {
    '*': 'allow',
    ...Object.fromEntries(
      SECRET_GLOBS.flatMap((g) => [
        [g, 'deny'],
        [`**/${g}`, 'deny'],
      ])
    ),
    ...Object.fromEntries(CREDENTIAL_PATHS.map((p) => [p, 'deny'])),
    '*.example': 'allow',
    '**/*.example': 'allow',
  };
  return { read: rules, edit: rules };
}

// ── harness adapters ────────────────────────────────────────────────────────

const reads = (paths) => paths.filter(Boolean).map((path) => ({ kind: 'read', path }));

/** @returns {Call[]} what a Claude Code tool call touches */
export function fromClaude({ tool_name: tool, tool_input: input = {} }) {
  switch (tool) {
    case 'Bash':
      return [{ kind: 'bash', command: input.command ?? '' }];
    case 'Read':
    case 'NotebookRead':
      return [{ kind: 'read', path: input.file_path ?? input.notebook_path ?? '' }];
    case 'Edit':
    case 'Write':
    case 'MultiEdit':
    case 'NotebookEdit':
      return [{ kind: 'edit', path: input.file_path ?? input.notebook_path ?? '' }];
    case 'Grep':
      return reads([input.path, input.glob]);
    case 'Glob':
      return reads([input.path, input.pattern]);
    default:
      return [];
  }
}

/** @returns {Call[]} what an OpenCode tool call touches */
export function fromOpencode(tool, args = {}) {
  switch (tool) {
    case 'bash':
      return [{ kind: 'bash', command: args.command ?? '' }];
    case 'read':
      return [{ kind: 'read', path: args.filePath ?? '' }];
    case 'edit':
    case 'write':
    case 'patch':
      return [{ kind: 'edit', path: args.filePath ?? '' }];
    case 'grep':
    case 'list':
      return reads([args.path, args.include]);
    case 'glob':
      return reads([args.path, args.pattern]);
    default:
      return [];
  }
}

/** Whether `cwd` is a linked worktree, and its branch: git's own answer. */
export function gitContext(cwd) {
  const git = (...args) => {
    try {
      return execFileSync('git', ['-C', cwd, ...args], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {
      return null;
    }
  };
  const dir = git('rev-parse', '--absolute-git-dir');
  const common = git('rev-parse', '--path-format=absolute', '--git-common-dir');
  return {
    inWorktree: Boolean(dir && common && dir !== common),
    branch: git('branch', '--show-current'),
  };
}

/** The PreToolUse answer for one hook payload: a deny, or null to let the call run. */
export function claudePreToolUse(input, ctx) {
  for (const call of fromClaude(input)) {
    const why = decide(call, ctx);
    if (why) {
      return {
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: `The agent guard refused this: it ${why}. See docs/agent-safety.md.`,
        },
      };
    }
  }
  return null;
}

async function main() {
  const [harness, phase] = process.argv.slice(2);
  if (harness !== 'claude' || phase !== 'pre') {
    console.error('usage: agent-guard.mjs claude pre   (stdin: the PreToolUse hook JSON)');
    process.exit(1);
  }
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  const input = JSON.parse(text);
  const answer = claudePreToolUse(input, gitContext(input.cwd ?? process.cwd()));
  if (answer) process.stdout.write(JSON.stringify(answer));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    // A guard that cannot read its input fails closed: exit 2 blocks the call.
    console.error(`agent-guard: ${err.message}`);
    process.exit(2);
  });
}
