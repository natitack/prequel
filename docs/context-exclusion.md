# Context exclusion: what an agent must not walk

`.gitignore` is the single source of exclusion for every tool. There is no `.claudeignore`,
`.cursorignore`, `.aiexclude` or other per-harness variant, and none should be added: a second list
drifts from the first. The rule is in [AGENTS.md](../AGENTS.md#context-exclusion); this page is what
it buys, and lives outside AGENTS.md because that file is loaded into every session.

| Ignored                                                                    | Why an agent must not walk it                                                     |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `.env*`, `.dev.vars*`                                                      | Secrets. Never read, quote or commit them; the agent guard refuses a read         |
| `.claude/settings.local.json`                                              | One person's harness settings                                                     |
| `.claude/worktrees/`                                                       | A backstop: worktrees live outside the tree, but a harness may still put one here |
| `node_modules`, `.pnpm-store`                                              | Installed dependencies: large, and not this repository's code                     |
| `dist`, `.turbo`, `.wrangler`, `*.tsbuildinfo`                             | Build output and local D1 and KV state: stale copies of source, or a database     |
| `coverage`, `coverage-do`, `coverage-react`                                | Generated reports                                                                 |
| `playwright-report/`, `test-results/`, `blob-report/`, `playwright/.auth/` | Test artefacts; `playwright/.auth/` holds live session state                      |
| `**/e2e/.features-gen*/`                                                   | Specs bddgen generates from the `.feature` files                                  |
| `lab/ui/.screenshots/`, `lab/ui/dist/`                                     | Generated captures and the lab's build                                            |
| `.dev-logs/`, `*.log`                                                      | Local logs, which can carry request data                                          |

## Secrets files

`pnpm run dev` generates each worker's `.dev.vars` (`scripts/dev/dev-vars.mjs`), and
`pnpm run deploy` generates and sets the deployed values; neither is ever committed, and gitleaks
scans every commit for a credential that slipped through. An agent never needs to open one: a
missing or wrong value shows as a refused request or a failed `envValidator()`, which
[troubleshooting.md](./troubleshooting.md#local-development) covers. The guard that enforces this in
every harness is [agent-safety.md](./agent-safety.md#what-the-guard-refuses).

## The second copies

Two tools cannot read `.gitignore`, so they keep their own copy of the entries they need:
`eslint.config.js` (its `'**/.claude/**'` ignore) and `.prettierignore`. Each says so in place.

`.claude/worktrees/` stays in all three because Claude Code hardcodes that path for subagent
isolation, and only a `WorktreeCreate` hook redirects its other worktree commands
([multi-agent-workflow.md](./multi-agent-workflow.md#where-worktrees-live)). An unignored checkout
there would be a whole copy of the repository one `git add -A` away from a commit.

## Adding an exclusion

Add it to `.gitignore` and nowhere else, unless a consumer cannot read `.gitignore`: then add it to
that consumer's own list too, with a comment in place saying why the second copy exists.
