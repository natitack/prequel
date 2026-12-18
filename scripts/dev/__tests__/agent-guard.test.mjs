import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CREDENTIAL_PATHS,
  claudePreToolUse,
  decide,
  fromClaude,
  fromOpencode,
  openCodePermission,
} from '../agent-guard.mjs';

const GUARD = fileURLToPath(new URL('../agent-guard.mjs', import.meta.url));

const bash = (command, ctx = {}) => decide({ kind: 'bash', command }, ctx);
const refused = (decision) => decision !== null;

describe('secret files', () => {
  it.each([
    '.env',
    '.env.local',
    'workers/api-gateway-worker/.dev.vars',
    '/home/me/src/prequel/workers/notes-worker/.dev.vars.production',
  ])('refuses reading or editing %s', (path) => {
    expect(decide({ kind: 'read', path })).toMatch(/secret/);
    expect(decide({ kind: 'edit', path })).toMatch(/secret/);
  });

  it.each([
    '.env.example',
    'workers/notes-worker/.dev.vars.example',
    'docs/env.md',
    'src/.environment.ts',
  ])('allows %s', (path) => {
    expect(decide({ kind: 'read', path })).toBeNull();
  });

  it.each([
    'cat .env',
    'cat workers/notes-worker/.dev.vars | head',
    'grep TOKEN .env.local',
    'cp .dev.vars /tmp/x',
    'echo SECRET=1 > .env',
    'cd workers && less notes-worker/.dev.vars',
  ])('refuses the command `%s`', (command) => {
    expect(bash(command)).toMatch(/secret/);
  });

  it.each(['cp .dev.vars.example .dev.vars.example.bak', 'ls -a', 'pnpm run dev'])(
    'allows the command `%s`',
    (command) => {
      expect(bash(command)).toBeNull();
    }
  );
});

describe('git', () => {
  it.each([
    'git commit --no-verify -m x',
    'git commit -n -m x',
    'git commit -nm x',
    'git push --no-verify',
    'git -C /repo push --no-verify origin feat',
    'PREPUSH_OFF=0 git push --no-verify',
  ])('refuses skipping the hooks: `%s`', (command) => {
    expect(bash(command)).toMatch(/hooks/);
  });

  it.each([
    'git push --force',
    'git push -f origin feat',
    'git push origin +feat',
    'git push origin +HEAD:feat',
    'git push --mirror',
  ])('refuses a force push: `%s`', (command) => {
    expect(bash(command)).toMatch(/force/);
  });

  it('allows --force-with-lease on a feature branch', () => {
    expect(bash('git push --force-with-lease origin feat/x')).toBeNull();
  });

  it.each([
    'git push origin main',
    'git push origin HEAD:main',
    'git push origin feat:refs/heads/main',
    'git push -u origin main',
  ])('refuses a push to main: `%s`', (command) => {
    expect(bash(command)).toMatch(/main/);
  });

  it('refuses a bare push from main, and allows one from a feature branch', () => {
    expect(bash('git push', { branch: 'main' })).toMatch(/main/);
    expect(bash('git push', { branch: 'feat/x' })).toBeNull();
  });

  it.each(['git push -u origin feat/main-menu', 'git push origin maintenance'])(
    'allows `%s`',
    (command) => {
      expect(bash(command)).toBeNull();
    }
  );

  it.each(['git checkout main', 'git switch main', 'git checkout -q main'])(
    'refuses `%s` inside a worktree',
    (command) => {
      expect(bash(command, { inWorktree: true })).toMatch(/worktree/);
      expect(bash(command, { inWorktree: false })).toBeNull();
    }
  );

  it.each([
    'git switch -c feat/x origin/main',
    'git checkout -b feat/x main',
    'git checkout main -- package.json',
    'git checkout feat/x',
  ])('allows `%s` inside a worktree', (command) => {
    expect(bash(command, { inWorktree: true })).toBeNull();
  });

  it('allows an ordinary commit and push', () => {
    expect(bash('git add -A && git commit -m "feat: x" && git push -u origin feat/x')).toBeNull();
  });

  it('allows the words in a commit message', () => {
    expect(bash('git commit -m "docs: never use --no-verify or push to main"')).toBeNull();
  });
});

describe('wrangler', () => {
  it.each([
    'wrangler delete',
    'pnpm exec wrangler delete --env production',
    'npx wrangler d1 delete notes-db',
    'wrangler kv namespace delete --binding CONTROL_KV',
    'wrangler kv key delete maintenance:notes:enabled --binding CONTROL_KV',
    'wrangler kv bulk delete keys.json --binding CONTROL_KV',
    'wrangler secret delete GATEWAY_SECRET',
    'wrangler rollback',
    'wrangler r2 bucket delete b',
    'wrangler d1 execute notes-db --remote --command "DELETE FROM notes"',
    'wrangler d1 execute notes-db --remote --file wipe.sql',
    'cd workers/notes-worker && pnpm exec wrangler d1 execute notes-db --remote --command="drop table notes"',
  ])('refuses `%s`', (command) => {
    expect(bash(command)).toMatch(/wrangler/);
  });

  it.each([
    'wrangler deploy --env staging',
    'wrangler d1 execute notes-db --local --command "DELETE FROM notes"',
    'wrangler d1 execute notes-db --remote --command "SELECT count(*) FROM notes"',
    'wrangler kv key get maintenance:notes:enabled --binding CONTROL_KV',
    'wrangler d1 migrations apply notes-db --remote',
    'wrangler tail',
  ])('allows `%s`', (command) => {
    expect(bash(command)).toBeNull();
  });
});

describe('fromClaude', () => {
  it('maps each tool to what it touches', () => {
    expect(fromClaude({ tool_name: 'Read', tool_input: { file_path: '/r/.env' } })).toEqual([
      { kind: 'read', path: '/r/.env' },
    ]);
    expect(fromClaude({ tool_name: 'Write', tool_input: { file_path: 'a/.dev.vars' } })).toEqual([
      { kind: 'edit', path: 'a/.dev.vars' },
    ]);
    expect(fromClaude({ tool_name: 'Bash', tool_input: { command: 'ls' } })).toEqual([
      { kind: 'bash', command: 'ls' },
    ]);
    expect(
      fromClaude({ tool_name: 'Grep', tool_input: { pattern: 'x', path: 'w', glob: '.env*' } })
    ).toEqual([
      { kind: 'read', path: 'w' },
      { kind: 'read', path: '.env*' },
    ]);
    expect(fromClaude({ tool_name: 'WebFetch', tool_input: { url: 'https://x' } })).toEqual([]);
  });
});

describe('fromOpencode', () => {
  it('maps each tool to what it touches', () => {
    expect(fromOpencode('read', { filePath: '.env' })).toEqual([{ kind: 'read', path: '.env' }]);
    expect(fromOpencode('edit', { filePath: '.dev.vars' })).toEqual([
      { kind: 'edit', path: '.dev.vars' },
    ]);
    expect(fromOpencode('bash', { command: 'git push -f' })).toEqual([
      { kind: 'bash', command: 'git push -f' },
    ]);
    expect(fromOpencode('glob', { pattern: '**/.env*' })).toEqual([
      { kind: 'read', path: '**/.env*' },
    ]);
  });
});

describe('a glob that names secrets', () => {
  it('refuses a pattern that would match them', () => {
    expect(refused(decide({ kind: 'read', path: '**/.env*' }))).toBe(true);
    expect(refused(decide({ kind: 'read', path: '**/.dev.vars' }))).toBe(true);
    expect(refused(decide({ kind: 'read', path: '**/*.ts' }))).toBe(false);
  });
});

describe('claudePreToolUse', () => {
  it('denies with the reason and the doc to read', () => {
    const answer = claudePreToolUse({ tool_name: 'Read', tool_input: { file_path: '.env' } }, {});
    expect(answer.hookSpecificOutput).toMatchObject({
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
    });
    expect(answer.hookSpecificOutput.permissionDecisionReason).toMatch(/docs\/agent-safety\.md/);
  });

  it('says nothing about an allowed call', () => {
    expect(claudePreToolUse({ tool_name: 'Bash', tool_input: { command: 'ls' } }, {})).toBeNull();
  });
});

describe('the hook command', () => {
  const hook = (input) => spawnSync('node', [GUARD, 'claude', 'pre'], { input, encoding: 'utf8' });

  it('prints a deny for a refused call', () => {
    const run = hook(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git push -f' } }));
    expect(run.status).toBe(0);
    expect(JSON.parse(run.stdout).hookSpecificOutput.permissionDecision).toBe('deny');
  });

  it('prints nothing for an allowed call', () => {
    const run = hook(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'pnpm test' } }));
    expect(run.status).toBe(0);
    expect(run.stdout).toBe('');
  });

  it('blocks when it cannot read its input', () => {
    expect(hook('not json').status).toBe(2);
  });

  it('refuses to run in a mode it does not have', () => {
    expect(spawnSync('node', [GUARD, 'opencode', 'post']).status).toBe(1);
  });
});

describe('openCodePermission', () => {
  it('denies every secret file and sign-in, then allows the committed examples', () => {
    const { read, edit } = openCodePermission();
    expect(edit).toEqual(read);
    for (const pattern of ['**/.env', '**/.env.*', '**/.dev.vars', '**/.dev.vars.*', '~/.ssh/id_*'])
      expect(read[pattern]).toBe('deny');
    const keys = Object.keys(read);
    expect(keys[0]).toBe('*');
    expect(keys.slice(-2)).toEqual(['*.example', '**/*.example']);
  });
});

describe('stored sign-ins', () => {
  const settings = JSON.parse(
    readFileSync(new URL('../../../.claude/settings.json', import.meta.url), 'utf8')
  );

  it.each(['~/.config/prequel/ai-key.env', '~/.claude/.credentials.json', ...CREDENTIAL_PATHS])(
    'denies %s in both harnesses',
    (path) => {
      expect(settings.permissions.deny).toContain(`Read(${path})`);
      expect(openCodePermission().read[path]).toBe('deny');
    }
  );
});
