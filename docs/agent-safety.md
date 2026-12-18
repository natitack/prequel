# Agent safety: the guard around coding agents

Coding agents here, Claude Code and OpenCode, read text they did not write (issues, web pages, CI
logs) and run with your git and Cloudflare sign-ins. A persuaded agent is the risk: one that was
talked into a move by something it read. prequel ships a small, **deny-only** guard for that case. It
refuses a short list of moves outright, allows the rest, and never asks for approval.

## What the guard refuses

| Refused                                                                                                  | Why                                                                                |
| -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Reading, quoting or editing `.env*` or `.dev.vars*`, anywhere                                            | They hold secrets; a value in a transcript is a leaked value                       |
| `git commit --no-verify`, `git push --no-verify`                                                         | The hooks are the gate in front of CI ([pre-push-gate.md](./pre-push-gate.md))     |
| A force push (`--force`, `-f`, `+<ref>`)                                                                 | It rewrites history someone else may have built on                                 |
| A push to `main`                                                                                         | Every change reaches `main` through a pull request and `CI Status Check`           |
| `git checkout main` or `git switch main` inside a worktree                                               | The main checkout is shared ([multi-agent-workflow.md](./multi-agent-workflow.md)) |
| Destructive wrangler: `delete`, `d1 execute --remote` writes, `kv … delete`, `secret delete`, `rollback` | They change the shared Cloudflare account and cannot be undone                     |

`git push --force-with-lease` on your own feature branch is allowed: it is what
[the sync skill](../.agents/skills/sync/SKILL.md) uses after a rebase. A refusal says what was refused and
why, so an agent can take the allowed route without a person.

## Where it is wired

The policy is one module, `scripts/dev/agent-guard.mjs`, and each harness calls it:

| Harness     | Wiring                                                                                       |
| ----------- | -------------------------------------------------------------------------------------------- |
| Claude Code | A `PreToolUse` hook in `.claude/settings.json`, and `permissions.deny` for secrets           |
| OpenCode    | The plugin at `.opencode/plugins/agent-guard.js`, plus `permission` rules in `opencode.json` |

The `deny` rules are the harness's own and hold even if the hook fails to start. They also cover the
stored sign-ins: `gh`, git, SSH, wrangler, both agents and `ai:key`. Change the guard and these configs by hand and review the diff like any other gate change:
an agent that can rewrite its own guard has none.

## What it is not

- **Not a sandbox.** The agent runs as your user, with your sign-ins. The guard matches text; a
  command it does not recognise (`cat .dev.v*rs`, a script that pushes for you) gets no decision.
  It stops a persuaded agent, not a malicious one.
- **Not a reviewer.** Everything not on the list is allowed. The gates that judge the work are the
  hooks, CI and a person reviewing the pull request.
- **Not the secrets store.** Local secrets are generated into gitignored `.dev.vars` files; deployed
  ones are set by `pnpm run deploy` with wrangler ([deployment-guide.md](./deployment-guide.md)). No
  shell exports a production credential, so there is little for an agent to read in the first
  place.

## Changing it

1. Edit `scripts/dev/agent-guard.mjs` and its tests by hand, outside an agent session.
2. Keep a new rule deny-only and specific: a refusal of something legitimate teaches agents to route
   around the guard.
3. Add the rule's row to [What the guard refuses](#what-the-guard-refuses).

Related: [context-exclusion.md](./context-exclusion.md) for what is never read,
[SECURITY.md](../SECURITY.md) for the application's own security model.
