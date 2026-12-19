# AGENTS.md

The guidance for this repository, for every AI harness and every human. `CLAUDE.md` only imports it.

A Cloudflare Workers template where **a product is a manifest entry**. One API gateway fronts the
products; each declares its realm, D1 identity store, cookie namespace, sign-in policy and route
allow-list in `@workers/product-manifest`, and auth wiring, gateway routing, maintenance
kill-switches, dev ports, deploy order and CI are all _derived_ from that. The example product is
**Notes**: an invite-only notes app with passkey and magic-link sign-in.

## Workspace Structure

pnpm workspaces → Turborepo → root `package.json` scripts. **13 packages** across four entries
(`pnpm-workspace.yaml`):

| Glob         | What lives there                                                                            |
| ------------ | ------------------------------------------------------------------------------------------- |
| `workers/*`  | 3 deployed Cloudflare Workers — `api-gateway-worker`, `notes-worker`, `notes-app-worker`    |
| `packages/*` | 8 shared libraries (`@workers/*`) — `shared`, `react-ui`, `product-manifest`, `spa-host`, … |
| `lab/*`      | 1 dev-only workspace (`@lab/ui`), the design lab; deploys nothing                           |
| `scripts`    | 1 tooling workspace (`@scripts/toolkit`) — oracles, generators, dev and deploy scripts      |

**Toolchain:** pnpm via `packageManager`, Node via `.nvmrc` and `engines`; pins and update policy
are in [docs/versions.md](docs/versions.md). `turbo.json` is the only build orchestration: `build`,
`test`, `test:coverage`, `test:react:coverage` and `typecheck` are cached tasks depending on
`^build`. `lint`, `format`, and every oracle and generator run only from the root `package.json`.

**These look like bugs and are not:**

- No workspace defines `lint`. Linting is root-only, one flat `eslint.config.js` over the whole tree
  ([why](docs/eslint-configuration.md#why-eslint-is-not-in-the-pre-push-gate)).
- `@workers/client-config` has no `scripts` block — it is a config package.
- Every workspace has two TypeScripts: `tsc` is 7 (`@typescript/native`), and `typescript` is
  `@typescript/typescript6`, the 6.0 API that type-aware ESLint still needs.
- No workspace has a `deploy` script. `pnpm run deploy` deploys every worker, in order
  ([deployment-guide.md](docs/deployment-guide.md)).
- No `wrangler.toml` carries a D1 or KV id. Bindings are by name, and `wrangler deploy` provisions
  what is missing.

**The root `test` chain is hand-written**, so a new workspace with tests needs a `test:<name>` script
added to it. `pnpm run ci-test-split:check` proves CI claims **every** suite — `test:coverage`,
`test:react:coverage`, and the plain `test` of a workspace that declares no coverage task — and a new
suite that nothing claims fails that check rather than going quietly untested.

## Documentation Hierarchy

| Level           | File                                                   | Purpose                                     |
| --------------- | ------------------------------------------------------ | ------------------------------------------- |
| Root            | This file                                              | Project-wide rules, anti-patterns           |
| Workers         | [workers/README.md](workers/README.md)                 | Common worker patterns                      |
| Worker-specific | `workers/{name}/README.md`                             | What it is, plus its invariants and gotchas |
| Packages        | [packages/README.md](packages/README.md)               | Shared code guidelines                      |
| Shared          | [packages/shared/README.md](packages/shared/README.md) | @workers/shared details                     |
| Design lab      | [lab/ui/README.md](lab/ui/README.md)                   | Iterating on UI; drafting screens           |

**Every workspace documents itself, in place.** Its `README.md` says what it is, how to run it and
its API, then — under **Invariants and gotchas** — the rules that break something quietly when
violated. Read both halves before changing that workspace. Overflow lives in `<workspace>/docs/`.

## Task Navigation

| When you need to...          | Read first                                                   | Then read                                                           |
| ---------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------- |
| Create a new worker          | [creating-new-workers.md](docs/creating-new-workers.md)      | [workers/README.md](workers/README.md)                              |
| Add a product (frontend app) | [adding-a-product.md](docs/adding-a-product.md)              | [product-manifest](packages/product-manifest/README.md)             |
| Add shared utility           | [packages/README.md](packages/README.md)                     | [packages/shared/README.md](packages/shared/README.md)              |
| Work on UI/theming/design    | [react-ui docs](packages/react-ui/docs/README.md)            | [lab/ui/README.md](lab/ui/README.md)                                |
| Understand testing           | [testing-conventions.md](docs/testing-conventions.md)        | Worker-specific README                                              |
| Understand an oracle         | [docs/oracles.md](docs/oracles.md)                           | [Executable Oracles](#executable-oracles)                           |
| Git workflow / PRs           | [git-workflow-guide.md](docs/git-workflow-guide.md)          | -                                                                   |
| See or track work in flight  | `gh issue list`                                              | [git-workflow-guide.md](docs/git-workflow-guide.md#issue-lifecycle) |
| Work alongside other agents  | [multi-agent-workflow.md](docs/multi-agent-workflow.md)      | [git-workflow-guide.md](docs/git-workflow-guide.md)                 |
| Deploy                       | [deployment-guide.md](docs/deployment-guide.md)              | [CI_CD.md](docs/CI_CD.md)                                           |
| Update dependencies          | [versions.md](docs/versions.md)                              | [update skill](.agents/skills/update/SKILL.md)                      |
| Manage D1 migrations         | [d1-migrations.md](docs/d1-migrations.md)                    | [api-gateway-worker README](workers/api-gateway-worker/README.md)   |
| Set up KV namespaces         | [kv-namespace-setup.md](docs/kv-namespace-setup.md)          | Worker README                                                       |
| Debug issues                 | [troubleshooting.md](docs/troubleshooting.md)                | -                                                                   |
| Understand security          | [SECURITY.md](SECURITY.md)                                   | [agent-safety.md](docs/agent-safety.md)                             |
| Find all docs                | [docs/README.md](docs/README.md)                             | -                                                                   |
| Open the devcontainer        | Open this folder in Zed or VS Code (**Reopen in Container**) | [docs/devcontainer.md](docs/devcontainer.md), [zed.md](docs/zed.md) |
| Spawn / clone a new repo     | [README.md](README.md#start-a-project-from-prequel)          | `node scripts/dev/project-init.mjs --slug <name> --port-offset <n>` |

## Anti-patterns

### Never Do

- **Never push directly to `main`** — always use feature branches
- **Never commit secrets** — no `.dev.vars`, API keys, or credentials in code
- **Never skip tests** — run `pnpm test` after every meaningful change
- **Never use Service Worker format** — always use ES modules
- **Never hardcode secrets** — use environment variables and wrangler secrets
- **Never create duplicate utilities** — check `@workers/shared` first
- **Never ignore failing CI** — fix before merging
- **Never leave wrong docs** — fix documentation errors immediately

### Always Do

- **Work in a worktree, and in one only** — already in one, it is yours: never create a second. In
  the main checkout, `pnpm run worktree:new <slug>` creates and provisions one before your first
  edit. See [Multi-Agent Worktree Contract](#multi-agent-worktree-contract)
- **Batch independent tool calls into one message** — every turn re-reads the whole context, so the
  number of turns is what a session costs
- **Run tests proactively** — `pnpm test` after changes, `pnpm run test:all` before committing
- **Use feature branches** — `git switch -c feature/description origin/main` (never checks `main`
  out, so it is safe in a worktree)
- **Check shared package first** — before creating new utilities
- **Export `AppType`** — required for RPC type inference
- **Use method chaining** — required for Hono RPC
- **Fix wrong docs immediately** — don't move on with incorrect documentation
- **Open an issue for anything you defer** — a defect you are not fixing now, a deferral, anything
  blocked on a human. See [Issue Tracking](#issue-tracking)

## Quick Reference

### Commands

```bash
# Worktrees (see "Multi-Agent Worktree Contract")
pnpm run worktree:new <slug>     # Create + provision one, outside the checkout. Prints its path.
pnpm run worktree:remove <slug>  # Yours: marks it finished, and the sweep removes it. Another's: removes it
pnpm run worktree:init           # Re-provision THIS worktree: deps, hooks, built packages
pnpm run main:sync               # Fast-forward the main checkout to origin/main (only way to move it)

# Development
pnpm run dev                # Every worker; front door at http://notes.localhost:1910
pnpm run dev:clean          # Kill orphaned processes + start (use if ports in use)
pnpm run dev:fresh          # Reset local env + start (clean slate)
pnpm run stack:check        # Is the running stack working? (read-only; 0 when nothing is up)
pnpm run reset:local        # Wipe local D1/KV, run migrations, seed
pnpm --filter @lab/ui dev   # Design lab: every react-ui component live, http://localhost:5198
pnpm run gen:product        # Scaffold the next product (docs/adding-a-product.md)
pnpm run cf:login           # wrangler login, its callback on the container's published port
pnpm run ai:key             # Store the agents' Anthropic or OpenRouter key; -- --remove clears it

# Deploy (opt-in; docs/deployment-guide.md)
pnpm run deploy             # Every worker to your account's workers.dev, after `wrangler login`
pnpm run deploy:ci          # Store the Cloudflare token as GitHub secrets: deploy on push to main
pnpm run maintenance -- notes on   # A product's kill-switch: on, off or status; production unless --env

# Verification
pnpm test                   # Run tests (do frequently!)
pnpm run test:all           # Full test suite + lint + typecheck
pnpm run typecheck          # TypeScript validation
pnpm run lint               # ESLint (type-aware), whole repo
pnpm run lint:fix           # Auto-fix ESLint issues
pnpm run oracles:run        # Every oracle CI runs, locally

# Git
git switch -c <prefix>/<slug> origin/main
git commit                  # lint-staged + gitleaks on the staged files
git push -u origin <branch> && gh pr create   # bounded pre-push gate; coverage runs in CI
```

The rest are in root `package.json` and [scripts/README.md](scripts/README.md).

### Cloudflare & GitHub Auth

Two sign-ins, once per container ([devcontainer.md](docs/devcontainer.md#sign-in)):
`gh auth login` and `pnpm run cf:login`. The agents' model is your own key: `pnpm run ai:key` stores
an Anthropic or OpenRouter key on a volume, and a host `ANTHROPIC_API_KEY` or `OPENROUTER_API_KEY`
wins over it ([model routes](docs/devcontainer.md#model-routes)). Local dev needs neither:
`pnpm run dev` generates each worker's secrets into its gitignored `.dev.vars`. `git` authenticates
through `gh auth setup-git`.

### Git Hooks

**CI is the authoritative gate.** `ci.yml`'s `CI Status Check` is the one required check
`.github/rulesets/main.json` commits `main` to ([CI_CD.md](docs/CI_CD.md#required-check)). The hooks
are a bounded subset in front of it:

- **pre-commit**: lint-staged (ESLint `--fix` + Prettier on staged files), then a gitleaks scan of
  the staged changes (`.gitleaks.toml`), and nothing else — run your workspace's tests yourself with
  `pnpm --filter <workspace> test`.
- **pre-push** (240s ceiling): the safety oracles (mostly gated on the diff),
  `turbo run typecheck --affected` and a changed-files `prettier --check`. Any real non-zero exit
  blocks the push.
- **CI only:** unit tests, whole-repo lint, coverage thresholds, knip, bundle size.

The knobs are `PREPUSH_DEADLINE_S=<n>`, `PREPUSH_OFF=1` and `PREPUSH_IGNORE_LOAD=1`, all
pre-push's; pre-commit has no off-switch. **Never `--no-verify`** — if the gate fails, it found
something. The stage roster and the local-vs-CI table are in
[docs/pre-push-gate.md](docs/pre-push-gate.md); coverage thresholds live in each workspace's vitest
config.

### Development Ports

Dev ports are **allocated, not chosen**: `pnpm run gen:product` writes them to
[`config/product-topology.json`](config/product-topology.json), and `topology:check` catches drift.
`pnpm run dev` shifts every port by 1000 × its **dev slot**, so up to 3 worktrees can run stacks at
once; `pnpm run dev:slots` lists the leases. Never add a slot dimension to the topology file. Full
account: [workers/README.md](workers/README.md#development-ports).

### Tech Stack

- **Backend**: Hono + Zod + Cloudflare Workers + D1 + KV, auth by Better Auth
- **Frontend**: React 19 + TypeScript + Vite + Tailwind
- **Testing**: Vitest + Playwright, its E2E in Gherkin (playwright-bdd)
- **Code Quality**: ESLint (type-aware) + Prettier + Husky + Knip + gitleaks
- **Monorepo**: pnpm + Turborepo + Syncpack

### Context Exclusion

**`.gitignore` is the single source of exclusion for every tool** — never add a `.claudeignore`,
`.cursorignore` or other per-harness variant. **`.env*` and `.dev.vars*` hold secrets: never read,
quote or commit them** — the agent guard refuses it in every harness, along with force pushes,
pushes to `main`, `--no-verify` and destructive wrangler. Details:
[docs/context-exclusion.md](docs/context-exclusion.md), [docs/agent-safety.md](docs/agent-safety.md).

## MCP

[`.mcp.json`](.mcp.json) declares one server, `prequel`, this repo's own
([`scripts/mcp/mcp-server.mjs`](scripts/mcp/mcp-server.mjs)). `.vscode/mcp.json`,
`.zed/settings.json` and `opencode.json` carry it in their harnesses' shapes, and
`pnpm run mcp:check` holds them all to `.mcp.json`.

Its tools are **derived, never listed**: `run_oracle` (every `*:check` script), `run_generator`
(every `gen:*`), `run_tests` (every workspace with a `test` script) and `repo_state`. Destructive
scripts are unreachable by construction — which is why **a script that mutates or is
non-deterministic must never be named `*:check`**. **Pass every tool `cwd`, your worktree's
absolute path**: without it the server answers for the tree it was launched in, which may not be
yours. Each answer's first line names the tree it answered for.

**Skills live at [`.agents/skills/<name>/SKILL.md`](.agents/skills).** `.claude/skills/` holds
generated pointer stubs for Claude Code: edit the source, never a stub, then run
`pnpm run gen:skills` (`skills:check` gates them). Why stubs: [.agents/README.md](.agents/README.md).

## Multi-Agent Worktree Contract

Several agents can work in sibling git worktrees sharing one object store, one `origin`, one
Cloudflare account and one set of dev ports. **Before your first edit, be in a worktree — one.** A
session an editor started in a worktree it made (Zed's picker) is already in its own: do not create
another from inside it, and on a detached HEAD cut a branch first
(`git switch -c <prefix>/<slug> origin/main`). `git rev-parse --show-toplevel` says which you are
in. In the main checkout, create one:

```bash
pnpm run worktree:new <slug> --branch <prefix>/<slug>   # prints the path on stdout
```

**There is one layout**, under `$XDG_DATA_HOME/prequel/worktrees/`
([where worktrees live](docs/multi-agent-workflow.md#where-worktrees-live)); `worktree:new` and
Zed's picker both use it, and `worktree:remove <slug>` removes either's. Never hand-roll
`git worktree add` to another place. A non-zero exit from `worktree:new` means the worktree is **not
provisioned**: run `pnpm run worktree:init` inside it.

**Your worktree is your boundary.** Never `cd` to another checkout and never check out `main` — the
main checkout is shared. You cannot remove the tree you are standing in either: `worktree:remove`
marks it finished, and a sweep that runs from outside removes it
([Finishing a worktree](docs/multi-agent-workflow.md#finishing-a-worktree)).

| Instead of                                           | Do                                                                   |
| ---------------------------------------------------- | -------------------------------------------------------------------- |
| `git checkout main && git pull` before work          | `git fetch origin main && git switch -c <prefix>/<slug> origin/main` |
| `git checkout main` to see what landed               | `git fetch origin main && git log --oneline origin/main`             |
| `git pull` in the main checkout                      | `pnpm run main:sync` — fast-forward only                             |
| `git checkout main && git branch -d <b>` after merge | `pnpm run worktree:remove <slug>` — it marks your tree finished      |

**Shared, so be careful:** the Cloudflare account (every deployed D1 and KV, including
`CONTROL_KV`'s kill-switches), the turbo cache (never set `TURBO_CACHE_DIR`), and `/tmp` (use
`mktemp`). The long form is [multi-agent-workflow.md](docs/multi-agent-workflow.md).

## Issue Tracking

**`gh issue list` is the work in flight.** Open an issue the moment work is approved but will not
land in the PR in front of you: a defect you are not fixing now, a deferral (say what triggers it),
anything blocked on a human, or multi-PR work.

**Body shape** — `## Problem`, `## Evidence`, `## Verify`, `## Acceptance criteria`, `## Notes`.
`Verify` is the load-bearing part: a command whose output adjudicates the current state, so the next
reader confirms rather than trusts — it prints a number and ends with `# fixed when N`. Exactly one
kind label. The template is `.github/ISSUE_TEMPLATE/work-item.md`.

**Labels** — `bug`, `enhancement`, `tech-debt`, `question`, `blocked`, `wontfix`. Scope goes in the
title prefix (`react-ui: …`).

**Reference it** — `Closes #N` in the **PR body** (a squash merge loses commit messages) closes on
merge; `Refs #N` links without closing, for multi-PR work. The full lifecycle is in
[git-workflow-guide.md](docs/git-workflow-guide.md#issue-lifecycle).

## Core Principles

### TDD (Test-Driven Development)

1. **Red**: Write failing test
2. **Green**: Minimal code to pass
3. **Refactor**: Clean up

Run one workspace at a time to avoid race conditions: `pnpm --filter {worker-name} run test`. See
[Testing Conventions](docs/testing-conventions.md): each proof goes
[where a test belongs](docs/testing-conventions.md#where-a-test-belongs), and no test is a
[drift detector](docs/testing-conventions.md#drift-detectors). Coverage floors live in each
workspace's vitest config, and `coverage-floors:check` keeps them from moving silently.

### DRY (Don't Repeat Yourself)

| Occurrences | Action                       |
| ----------- | ---------------------------- |
| 1           | Keep inline                  |
| 2           | Consider extracting          |
| 3+          | Extract to `@workers/shared` |

See: [packages/README.md](packages/README.md)

## Hono Patterns

- **`createOpenApiRouter`** from `@workers/shared` for new routers, with `registerOpenApiSpec` and
  `registerScalarUI` registered before any route — every such worker serves `GET /openapi.json` and
  `GET /docs`.
- **Export `AppType`** (`export type AppType = typeof app`) — RPC type inference needs it, and
  method chaining keeps the route types.
- **`zValidator()`** with a schema from `@workers/shared` at every request boundary.
- **Shared endpoint factories** such as `createHealthEndpointHandler`, rather than hand-written
  health and common endpoints.

Worked examples: [workers/README.md](workers/README.md#common-patterns) and
[notes-worker](workers/notes-worker/README.md).

## Security

Multi-layer zero trust. Service-to-service calls carry a gateway token (`X-Gateway-Secret`, signed
for you by `callServiceBinding` from `@workers/shared`); users authenticate with Better Auth
(cookie sessions, passkey + magic link), invite-only. Auth is database-per-realm, so
api-gateway-worker mounts its own `requireAuth()` from `./middleware.js`, which binds
`requireUserAuth` per realm. See [SECURITY.md](SECURITY.md).

## Logging Standards

Workers and packages log through `createLogger({ serviceName })` from `@workers/shared`:
`logger.info|warn|error('event-name', 'Description', { context })`. `console.log` there is an ESLint
warning; `console.info`, `console.warn` and `console.error` are allowed for special cases. Tests and
`scripts/` may use any console method. See
[docs/eslint-configuration.md](docs/eslint-configuration.md).

## Code Standards

- TypeScript, ES modules only
- Import all methods, classes, and types explicitly
- Use Hono Stack patterns (method chaining, Zod validation)
- Never bake secrets into code
- Proper error handling and logging (see Logging Standards above)
- **Comments follow [docs/code-comments.md](docs/code-comments.md)**: a contract, a why, a
  consequence, a pointer, a directive or `TODO(#N):`, in the present tense. No history, dates, issue
  numbers, incident stories, orders to the reader or capitals for emphasis (`comments:check`).

## Executable Oracles

Automated checks that constrain the code. Each runs in the pre-push hook, CI, or both — some hard
gates run a scoped subset locally and the full form in CI. **The names below are the index; what
each oracle catches is the same-named `###` section in [docs/oracles.md](docs/oracles.md).**
`pnpm run oracles:check` enforces the pair: every gated oracle is named here (O2), and everything
named here has a section there (O4).

### Hard Gates (block push)

Every name is a `pnpm run …` script, and `(CI)` marks one that runs there rather than in the
pre-push hook:

`typecheck` · `lint` (CI, whole repo) · `test:coverage` (CI) · `knip` (CI) · `syncpack:check` ·
`install-scripts:check` · `format:check` · `migration-indexes:check` · `public-apps:check` ·
`topology:check` · `spa-headers:check` · `app-icons:check` · `kv-namespaces:check` ·
`d1-databases:check` · `check:product-wiring` · `auth-origins:check` ·
`secrets:check` · `workflow-inputs:check` · `workflow-permissions:check` · `workflows:check` ·
`workflow-size:check` · `workflow-shell:check` · `workflow-hardening:check` ·
`workflow-expressions:check` · `tokens:check` · `preview-coverage:check` · `e2e-bdd:check` ·
`docs:check` · `doc-weight:check` · `comments:check` · `encoding:check` · `tsconfig:check` ·
`gate-name:check` · `mcp:check` · `skills:check` · `ci-test-split:check` ·
`coverage-floors:check` · `oracles:check` · `hooks:check` · `worktree-root:check` ·
`root-files:check` · `scripts-layout:check`

Two are a path rather than a script: `bash scripts/oracles/check-bundle-size.sh` (CI) catches a
bundle over Cloudflare's size limit, and `bash scripts/oracles/validate-migrations.sh` catches
unacknowledged destructive SQL.

### Soft Gates (warn only)

These warn and never block: the dependency audit
(`bash scripts/oracles/check-vulnerabilities.sh`) for known CVEs in production dependencies;
ESLint's `complexity` and `max-depth` rules; assertion density
(`bash scripts/oracles/check-assertion-density.sh`); and the benchmarks
(`pnpm --filter @workers/shared bench`).

### Runtime Oracles

`envValidator()`, in each worker's `index.ts`, catches a missing secret or env var on the first
request. The Zod schemas at every `zValidator()` boundary catch invalid request and response data.

### Test Oracles (run within test suites)

Property-based tests catch schema edge cases the hand-written ones miss; contract mock validation
catches a mock service binding drifting from the real Zod schema; and route-group exhaustiveness
catches a gateway subtree mounted with no classification. Their files are in
[docs/oracles.md](docs/oracles.md#test-oracles).

### Adding New Oracles

An oracle must be **fast**, **deterministic**, **offline** and **listed here**: one the next reader
does not know about is one they will not run, and may delete believing it is dead.

1. Put it in `scripts/oracles/` (generators in `scripts/gen/`), keeping the `check-`/`gen-` filename
   prefix — the pre-push diff guards recognise it
2. Make it runnable via a single command (script or pnpm script)
3. Integrate into pre-push hook (`.husky/pre-push`) and CI (`.github/ci-oracles.json`)
4. Add it to the tables above and give it a section in [docs/oracles.md](docs/oracles.md)
5. Decide: hard gate (blocks push) or soft gate (warns only)
6. Test that the LLM can interpret the error output and fix the issue

The paragraphs below are read by the oracle-wiring check as standing exemptions: each script named
in one may stay out of every gate, and deleting the paragraph re-arms the check.

**`gen:product:check` is NOT an oracle.** It is the product scaffolder's dry run, and the only drift
it can detect — a `products/` file missing from the generated barrel — is already a hard gate as
product wiring's C1.

**`stack:check` is NOT an oracle either**: it probes live processes, so wire it into no gate. It
keeps a `:check` name because it is strictly read-only and **exits 0 when no stack is running** — an
agent will call it over MCP with nothing up, and a non-zero exit would read as a failing oracle.
`--require full` asks for the strict answer.

## Documentation

When making changes, update relevant docs in the same PR:

| Change Type                   | Update                                                    |
| ----------------------------- | --------------------------------------------------------- |
| Worker API                    | that worker's `README.md`                                 |
| An invariant, or a new gotcha | the **Invariants and gotchas** section of the same README |
| Shared utility                | `packages/shared/README.md`                               |
| Project structure             | `README.md`                                               |
| Coding standards              | this file                                                 |
| A toolchain pin               | `docs/versions.md`                                        |
| A plan                        | its issue — never a file in the tree (L9)                 |
| Security                      | `SECURITY.md`                                             |
| A new workspace               | its own `README.md`, **and** a row in `docs/README.md`    |

**One fact, one home.** A workspace's docs live in its own `README.md`, with overflow in
`<workspace>/docs/` linked from it (L2, L6). Root `/docs` holds only what spans workspaces. When
another file already states a fact, link to it rather than restating it; a copied paragraph fails L10.
**Weight is a gate** (`config/doc-oracle.json`): a file has a budget (L1), and so does its area,
in bytes and in file count (L7). So when a file grows past its budget, condense it; do not split it.
The [`tidy-docs` skill](.agents/skills/tidy-docs/SKILL.md) is the procedure. **Write in the present
tense**; history belongs in commit messages and PRs (L4, L5).

---

_See [docs/README.md](docs/README.md) for complete documentation index._
