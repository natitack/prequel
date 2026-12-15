---
name: commit
description: >-
  Commit staged changes with awareness of the husky pre-commit hooks. Reviews the
  conversation for skill-improvement opportunities after committing.
  Trigger: "commit", "commit this", "make a commit", "commit my changes", "save this",
  "commit what we have".
allowed-tools: Bash, Read, Glob, Grep
---

# Commit

Commit staged work as a clean Conventional Commit, aware of the bounded husky pre-commit hook that
runs on every `git commit`.

## Stage and review

1. Stage specific files with `git add <file>`; never `git add -A` or `git add .`.
2. Check that no secret is staged (`.dev.vars`, `.env*`, credentials, API keys).
3. `git diff --cached --stat` shows what will be committed.

## Commit message

Conventional Commits: `type(scope): subject`, imperative mood, first line under 72 characters. Types
are `feat | fix | refactor | docs | test | chore | ci`; the scope is the workspace or area
(`shared`, `gateway`, `notes-app`, `scripts`). Match the existing style with `git log --oneline -10`.

Write the message with a heredoc so the body and footer stay intact:

```bash
git commit -m "$(cat <<'EOF'
refactor(shared): one redactSensitiveHeaders for /debug/echo

Extract the duplicated header redaction into @workers/shared so
/debug/echo and the gateway logger share one implementation.

Co-Authored-By: <running-assistant-model> <noreply@anthropic.com>
EOF
)"
```

- The footer for AI-assisted commits is what the harness supplies for the running assistant; do not
  hardcode a model version.
- A trailing `(#NNN)` on the subject is appended at squash-merge time; do not add it by hand.
- No commitlint or `commit-msg` hook enforces the convention, so matching the style is on you.

## The pre-commit hook

The hook tees its output to a log and gates the commit on two stages:

| Stage               | What runs                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------- |
| `[1/2]` lint-staged | `eslint --fix` and prettier on staged `*.{ts,tsx,mjs}`, prettier on staged `*.{json,jsonc,md}` |
| `[2/2]` secret scan | gitleaks over the staged changes (`.gitleaks.toml`); a finding blocks the commit               |

lint-staged may re-stage files it reformatted. **It runs no tests:** run the suite of each workspace
you changed first, with `pnpm --filter <workspace> test`.

**If it fails**, read the log (newest: `ls -t /tmp/pre-commit-*.log | head -1`), and fix the cause.
Never `--no-verify`: a skipped check resurfaces in `push` or CI, and the agent guard refuses it
([agent-safety.md](../../../docs/agent-safety.md)).

For a large changeset the commit may run in the background; confirm it landed with
`git log --oneline -1`.

Then `push` runs the pre-push gate, or `ship` commits, pushes and opens a PR in one pass. A branch
behind `main` with a conflict wants `sync` first.

## After committing: skill review

Scan the conversation for skill-improvement opportunities. Say nothing if nothing stands out.

Look for three kinds only:

- **Gap**: something a skill should have told you (a command, gotcha or step that would save time).
- **Correction**: a skill told you something wrong or outdated.
- **Reinforcement**: a non-obvious approach worked and should be written down.

Skip anything task-specific, already in AGENTS.md or a skill, or obvious to any model. Report a
finding as:

> `[gap|correction|reinforcement]` **{skill file}**: {one-line description}

Do not edit skill files automatically.

Sibling skills: [.agents/README.md](../../README.md#skills).
