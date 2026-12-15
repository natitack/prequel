# `.agents/`

Harness-neutral agent assets, in the [Agent Skills](https://agentskills.io) standard's directory:
an open format that Claude Code, OpenCode, Codex, Cursor, Gemini CLI, Copilot and others read.
Guidance files follow the same rule: `/CLAUDE.md` only imports `AGENTS.md`, because a filename may be
vendor-specific and the content never is.

| Path                | What it is                                         |
| ------------------- | -------------------------------------------------- |
| [`skills/`](skills) | One `<name>/SKILL.md` per skill. The real content. |

## Skills

A skill is a procedure a session loads on demand, matched by its `description`. Each one links back
here for its siblings.

| Situation                                                    | Skill                      |
| ------------------------------------------------------------ | -------------------------- |
| Save staged work as a commit                                 | `commit`                   |
| Send commits to the remote (runs the bounded pre-push gate)  | `push`                     |
| Rebase a branch that has fallen behind `main`                | `sync`                     |
| Open a PR and watch its CI                                   | `create-pr`                |
| A reviewer left comments to address                          | `address-pr-feedback`      |
| Commit, push and open a PR in one pass (stops at an open PR) | `ship`                     |
| Take a change all the way through merge and cleanup          | `merge`                    |
| Routine dependency, dead-code and docs maintenance           | `update`                   |
| A major-version dependency bump                              | `major-update`             |
| Add coverage for undertested behavior                        | `expand-tests`             |
| Consolidate, de-flake or clean up existing tests             | `refactor-tests`           |
| Sweep a target: expand, then refactor, its tests             | `assay`                    |
| Condense a docs area: dedupe, cut history, fold fragments    | `tidy-docs`                |
| Strip history from, and condense, an area's code comments    | `tidy-comments`            |
| Look up external library docs                                | `lookup-docs`              |
| Write, run or debug E2E scenarios                            | `playwright-e2e-tests`     |
| Debug runtime behavior in the browser                        | `playwright-runtime-debug` |
| Visually verify or iterate on UI changes                     | `playwright-ui-iteration`  |

## Invariants and gotchas

### `.claude/skills/` holds generated stubs: edit the source here, never a stub

`pnpm run gen:skills` writes one pointer stub per skill into `.claude/skills/<name>/SKILL.md`, and
`pnpm run skills:check` gates them. Each stub is the source's front matter verbatim plus a body
saying to read the real file.

**Why a stub.** Claude Code reads `~/.claude/skills/`, `.claude/skills/` and `<plugin>/skills/`, and
nothing else, so without the stubs no skill reaches it. OpenCode and most other harnesses read
`.agents/skills/` directly.

**Why not a symlink or a plugin.** A checkout on a filesystem without symlink support (a 9p mount of
an NTFS path, or `core.symlinks=false`) checks a symlink out as a text file holding its target. A
repo-local plugin marketplace resolves its path against the main checkout, so every sibling worktree
would load `main`'s skills rather than its own branch's.

**Why drift is a hard gate.** The duplicated bytes are the front matter, and `description` is what a
harness matches a request against. A description tuned here without regenerating leaves Claude Code
routing on the old wording while every other harness routes on the new one, and nothing reports it.
`skills:check` byte-compares the stubs, and it and `gen:skills` share one renderer.

### Skills are formatted; stubs are not

`format` and `format:check` cover `.agents/**/*.md`. `.prettierignore` excludes `.claude/skills`:
`skills:check` owns those bytes, and a prettier pass over a generated file fights the generator.

### Each harness reads the MCP server from its own file

The repository's MCP server, `prequel`, exposes every oracle, generator, per-workspace test run and a
`repo_state` probe ([AGENTS.md](../AGENTS.md#mcp)). Claude Code reads the root `.mcp.json`, VS Code
reads `.vscode/mcp.json`, OpenCode reads `opencode.json`, and Zed reads `.zed/settings.json`.
`mcp:check` holds them all to `.mcp.json`. OpenCode substitutes `{env:VAR}` and not `${VAR}`, which is
why its file is derived rather than copied by hand.
