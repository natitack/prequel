# Scripts

The repository's own tooling: oracles, generators, the local dev harness, CI helpers and deploy.

**This directory is a pnpm workspace — `@scripts/toolkit`.** It deploys nothing and ships nothing;
it is a workspace so that a change here is proven by a suite. Tests go in
`scripts/<family>/__tests__/*.test.mjs`, collected by `scripts/vitest.config.mjs` and run by
`pnpm run test:scripts`; its coverage floors are in that config. The `scripts/__tests__/*.test.sh`
shell suites are not collected: each is run by its own `ci.yml` step.

## Overview

One directory per family — that is the map; the sections below cover the scripts reached for most:

| Directory    | What lives there                                                                          | Documented in                           |
| ------------ | ----------------------------------------------------------------------------------------- | --------------------------------------- |
| `oracles/`   | **Executable oracles** (`check-*`, `validate-*`). Each is one command; most gate push/CI. | the oracle table in `/AGENTS.md`        |
| `gen/`       | **Generators** (`gen-*`) for the committed artefacts those oracles diff against.          | same table, beside each `*:check`       |
| `dev/`       | The local harness: dev stack, local secrets, worktrees, session context, maintenance      | below + `/docs/multi-agent-workflow.md` |
| `db/`        | D1 migration apply (local) and environment reset                                          | below + `/docs/d1-migrations.md`        |
| `ci/`        | Scripts whose home is a workflow job, and the repository's ruleset                        | `/docs/CI_CD.md`                        |
| `deploy/`    | The opt-in `pnpm run deploy` and `deploy:ci`                                              | `/docs/deployment-guide.md`             |
| `reports/`   | Telemetry: hook timings and session cost                                                  | their own `--help` output               |
| `mcp/`       | The repo's MCP server                                                                     | [below](#the-mcp-server)                |
| `lib/`       | Shared libraries, sourced or imported — never executed directly                           | below                                   |
| `__tests__/` | The shell test suites for the scripts above; real CI gates                                | `/docs/testing-conventions.md`          |
| `docs/`      | Overflow for this README                                                                  | [below](#session-contextsh)             |

The `oracles/` and `gen/` families are not re-listed file by file: the oracle table in
[AGENTS.md](../AGENTS.md) is their one list, and `ls scripts/oracles/ scripts/gen/` is what exists.

**`pnpm run scripts-layout:check` holds the tree to this table.** A new directory is a row here; a
file directly under `scripts/`, a `check-`/`gen-` file outside its home, a test suite outside
`__tests__/` and an oracle no gate runs all fail it. Its exceptions, each with a reason, are in
[`config/scripts-layout.json`](../config/scripts-layout.json).

**Filenames keep their `check-`/`gen-`/`dev-` prefixes inside their directories.** The prefixes are
how the pre-push hook's diff guards recognise them.

### Frequently reached for

Every one of these is `pnpm run <script>` unless noted.

| Script                 | Purpose                                                                     | Script                        |
| ---------------------- | --------------------------------------------------------------------------- | ----------------------------- |
| `worktree-new.sh`      | Create + provision a worktree                                               | `worktree:new <slug>`         |
| `worktree-init.sh`     | Provision a git worktree                                                    | `worktree:init`               |
| `worktree-remove.sh`   | Remove a worktree, or mark the one it runs in finished, refusing work loss  | `worktree:remove <slug>`      |
| `worktree-list.sh`     | Every worktree with its branch, dev slot, and whether it is dirty or merged | `worktree:list`               |
| `worktree-prune.sh`    | The sweep: remove finished worktrees from outside them                      | `worktree:prune`              |
| `main-sync.sh`         | Fast-forward the main checkout to `origin/main`                             | `main:sync`                   |
| `dev-vars.mjs`         | Write each worker's gitignored `.dev.vars` from its required secrets        | `dev:vars`, `dev`             |
| `dev-start.sh`         | Start a dev stack in a dev slot                                             | `dev`                         |
| `dev-kill.sh`          | Stop **this worktree's** stack                                              | `dev:kill`                    |
| `dev-slot.mjs`         | Lease/list dev-port slots                                                   | `dev:slots`                   |
| `stack-check.sh`       | Is the running stack working?                                               | `stack:check`                 |
| `deps-fresh.mjs`       | Stop `dev` early when the install lags pnpm-lock.yaml                       | (dev-start pre-flight)        |
| `maintenance.mjs`      | A product's maintenance kill-switch in `CONTROL_KV`                         | `maintenance`                 |
| `cf-login.sh`          | `wrangler login`, its callback on the published port                        | `cf:login`                    |
| `project-init.mjs`     | Rebrand a spawned repo's Compose name, host ports, and Cloudflare prefixes  | `project:init`                |
| `ai-key.mjs`           | Store the agents' Anthropic or OpenRouter key, shared or per harness        | `ai:key`                      |
| `ai-env.sh`            | Pick each agent's model route: a host key, else the stored one              | (sourced by every shell)      |
| `agent-acp.sh`         | Start Claude Code's or OpenCode's ACP server for Zed, on that route         | (Zed's `agent_servers`)       |
| `session-context.sh`   | Worktree/dev-slot/last-session state                                        | `bash dev/session-context.sh` |
| `repo-protect.mjs`     | Apply `.github/rulesets/main.json` to the repository                        | `repo:protect`                |
| `deploy.mjs`           | Every worker to the account `wrangler login` chose, in dependency order     | `deploy`                      |
| `deploy-ci.mjs`        | Arm the deploy workflow with the repository's Cloudflare secrets            | `deploy:ci`                   |
| `pre-push-report.mjs`  | Hook telemetry percentiles                                                  | `hooks:report`                |
| `session-report.mjs`   | What an agent session cost in context                                       | `session:report`              |
| `migrate-local.mjs`    | Apply every D1 migration locally                                            | `db:migrate:local`            |
| `reset-environment.ts` | Wipe + re-seed an environment                                               | `reset:*`                     |

### Shared libraries (`scripts/lib/`)

Sourced or imported, never executed. The shell libraries are functions only — safe to `source`
under `set -e`.

| Library               | Purpose                                                                                   | Used by                                             |
| --------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `changed.sh`          | Changed-file / affected-workspace detection                                               | the git hooks, `lint-changed.sh`                    |
| `worktree.sh`         | Worktree identity and process ownership — which of the sibling checkouts owns a given pid | `dev-start.sh`, `dev-kill.sh`, the worktree scripts |
| `health.sh`           | The single-shot "is this worker up" assertions — 2xx and JSON and `.status == "healthy"`  | `dev-start.sh`, `stack-check.sh`                    |
| `wrangler-scan.mjs`   | Every worker's `wrangler.toml`, parsed                                                    | most product oracles, `dev-vars.mjs`                |
| `workspace-roots.mjs` | The workspaces `pnpm-workspace.yaml` declares, and which of them have tests               | `ci-test-split:check`, `coverage-floors:check`      |
| `repo-root.mjs`       | The repository's root, absolute                                                           | scripts and their tests                             |

---

## Development Scripts

All in `scripts/dev/`.

### dev-vars.mjs

`pnpm run dev` runs it before the stack starts; `pnpm run dev:vars` runs it alone. It reads the
names each worker's `wrangler.toml` lists under `[secrets] required` and appends the missing ones to
that worker's `.dev.vars`, which `wrangler dev` reads. No secrets manager is involved:

- A name ending `SECRET`, `TOKEN` or `_KEY` gets a random value, the same in every worker that names
  it, so the gateway and its backends agree on `GATEWAY_SECRET`
- A `*_OWNER_EMAILS` name gets `$PREQUEL_OWNER_EMAIL`, or `owner@example.com`
- Anything else is written empty, for a person to fill in

A value already in a file is never rewritten, so a second run changes nothing and a hand-set value
stays. Files are written mode 600 and are gitignored. Deployed environments take theirs from
`wrangler secret put`. `pnpm run secrets:check` answers a different question: it derives the
manifest's auth secrets and checks every worker requires them.

### worktree-new.sh

Creates a worktree at the root and provisions it, in one call. **This is how a worktree should be
created** — see
[multi-agent-workflow.md](../docs/multi-agent-workflow.md#where-worktrees-live) for why not
`git worktree add` and not your harness's own command.

```bash
pnpm run worktree:new <slug>                        # branch named <slug>, from origin/main
pnpm run worktree:new <slug> --branch <prefix>/<slug>
pnpm run worktree:new <slug> --detach               # no branch to own
pnpm run worktree:new <slug> --base <ref>
cd "$(pnpm run --silent worktree:new <slug>)"       # idempotent: reuses one that exists
```

**`--branch <name>` resolves in order: local, then `origin`, then new.** A local branch is checked
out; a name that exists only on `origin` (a PR branch) is fetched and checked out as a local branch
tracking `origin/<name>`; anything else is a new branch from `--base`. Provisioning then builds
`packages/*` from that checkout, so a worktree made for a PR branch never carries main's `dist`.

**Every human-readable line goes to stderr; stdout carries the absolute path and nothing else.** That
is what lets the same script serve as Claude Code's `WorktreeCreate` hook, which must print a path.

Exit codes are asymmetric on purpose: **0** when the worktree exists and its path is on stdout, even
if provisioning complained (`worktree:init` recovers that, while a failure would strand a worktree
whose path the caller never learns); **1** when it could not be created; **2** on bad usage.

### worktree-remove.sh

The counterpart, and Claude Code's `WorktreeRemove` hook.

```bash
pnpm run worktree:remove <slug>
pnpm run worktree:remove <slug> --force           # discard uncommitted/unpushed work
pnpm run worktree:remove <slug> --delete-branch
```

**It refuses rather than destroys.** `git worktree remove` declines a dirty tree but not commits
that exist only there, the one case where removing the directory loses work. Both are checked and
named, and `--force` is the single override. Commits a merged pull request contains count as saved.
It also refuses a tree a process lives in.

**Run inside the tree it names, it marks instead of removing**, and `worktree-prune.sh` removes the
tree later: [Finishing a worktree](/docs/multi-agent-workflow.md#finishing-a-worktree). The branch
survives by default: it is a ref in the shared object store and costs nothing to keep.

### worktree-init.sh

Makes a git worktree usable. Idempotent, ~5s once provisioned. `worktree:new` runs it in the
foreground and `.husky/post-checkout` in the background for a tree anything else made; run it
directly to wait for that, or to repair a tree. It leaves a status file and step timings
([multi-agent-workflow.md](/docs/multi-agent-workflow.md#worktree-setup)).

```bash
pnpm run worktree:init
pnpm run worktree:init -- --fix-store   # also repoint the pnpm store (see below)
pnpm run worktree:init -- --quiet
```

A new worktree gets every **tracked** file and nothing else. This script supplies the rest: installs
dependencies, repairs the git hooks, and builds the dist-emitting packages (usually a turbo cache
restore, since that cache is shared across worktrees). It copies no secrets: `pnpm run dev` writes
the worktree's own.

**The hooks step catches two invisible failures**: hooks _missing_ (`core.hooksPath` points at a
directory husky has not populated, so a commit runs zero checks) and hooks _borrowed_ (a relative
path is stored once for the whole repository, so git can resolve it in a neighbouring checkout).
This script pins an absolute per-worktree `core.hooksPath`, then asks git where it would actually
look (`git rev-parse --git-path hooks/pre-commit`) and requires the answer to land inside this
worktree. `pnpm run hooks:check` is the same assertion as an oracle.

**Store placement.** pnpm can only hardlink within a filesystem. If the store and the repo are on
different devices, pnpm silently copies, so each worktree's `node_modules` becomes a full physical
copy. This script reports the mismatch and prints the fix; `--fix-store` opts in.

### session-context.sh

Run it directly (`bash scripts/dev/session-context.sh`), or wire it to whatever start-of-session hook
your harness offers — Claude Code's is `SessionStart`, in `.claude/settings.json`. It is also exposed
over MCP as the `repo_state` tool (see [MCP](../AGENTS.md#mcp)). **Advisory only** — it never
installs, builds, kills or writes anything, because a hook that provisions in the background lets the
agent start editing against a half-populated `node_modules`. It exits 0 on any failure.

It reports what an agent cannot otherwise know at session start: whether it is in the shared main
checkout (and how far behind `origin/main`), whether this worktree is provisioned (including both
invisible hook cases and a built `dist/` older than its source:
[`dist-freshness.mjs`](./dev/dist-freshness.mjs)), which worktree holds the dev ports, what this
worktree's last completed session cost, and whether the copy of the script that just ran is the one
on `origin/main`.

**Two bounds are load-bearing.** The session-cost reading runs `session-report.mjs` on builtins only,
so it works in an unprovisioned worktree, and is bounded by `--stale-secs 120` and
`--max-bytes 134217728`; anything over the byte budget is named in the output rather than dropped.
The staleness reading hashes this file's blob against the `origin/main` ref already on disk, and
never runs, sources or expands it. The testing seams, and which suite owns which half:
[docs/session-context.md](docs/session-context.md).

### dev-start.sh / dev-kill.sh

`pnpm run dev` → `dev-vars.mjs` → `dev-start.sh`, which starts every worker in service-binding tier
order with health-check gating between tiers. `dev-kill.sh` stops them, and `dev-start.sh` calls it
both up front and from its SIGINT trap.

```bash
pnpm run dev                 # refuses if another worktree owns the ports
DEV_FORCE=1 pnpm run dev     # bypass the refusal (both stacks fight; not advised)
pnpm run dev:kill            # stop only this worktree's dev processes
```

**Both are scoped to the worktree they run in.** A process belongs to this worktree only if its
`/proc/<pid>/cwd` resolves here (longest-prefix match over `git worktree list`) **and** its `comm` is
a real dev binary rather than a shell — two independent filters in
[`lib/worktree.sh`](lib/worktree.sh). Foreign processes are reported by worktree and branch, never
killed: a box-wide `pkill -f 'workerd|wrangler.*dev'` would tear down every other worktree's dev
servers and the workers of their in-flight test runs.

**Ports are slot-shifted, and a listening socket is the lease.** Worker, inspector and Vite ports are
literals in `workers/*/wrangler.toml` and `workers/*/vite.config.ts`, so on their own they allow one
dev stack. A dev **slot** shifts every port by `SLOT_STRIDE * slot`, so up to `MAX_SLOTS` (3)
worktrees run at once: a product on slot `n` is `<id>.s<n>.localhost:1910` through
[`front-door.mjs`](./dev/front-door.mjs). `dev-start.sh` preflights only the ports its stack and slot
will bind and refuses by naming the owning worktree. There is no lock file: `ss` → pid → cwd cannot
go stale.

**`ports.reserved` carries an owner, and only `boundBy != "external"` is swept or preflighted.**
Generated from [`lib/ports.mjs`](./lib/ports.mjs) into `config/product-topology.json`, it answers
"the allocator must not hand this out", which is wider than "my dev stack binds this": the design
lab's 5198 is reserved, and `dev:kill` names it when it is listening but never kills it.

**Each worktree gets its own wrangler dev-service registry** via `WRANGLER_REGISTRY_PATH`
(`~/.cache/prequel/wrangler-registry/<slug>`, `registryPathFor()` in `lib/dev-ports.mjs`), because
wrangler's default registry is global and keyed by worker **name**: the last writer wins, and one
worktree's gateway binds another's backend. `scripts/dev/dev-worker.mjs` recomputes the path itself
and refuses to start on an inherited registry belonging to another worktree, which covers entry
points that skip `dev-start.sh` (Playwright's `webServer`, a worker's `preview:built`).

**Health-gate budgets are ceilings, not costs** — a gate returns the moment its worker is healthy.
`GATE_SCALE` multiplies two factors: the dev slot (×2 on a non-zero slot) and the repo root's
filesystem (×6 on 9p/virtiofs/CIFS/NFS). `DEV_GATE_SCALE=<n>` overrides both; `DEV_GATE_LOG=<path>`
appends one `name,port,elapsed,budget,result` row per gate, which is how a budget is re-derived.

### maintenance.mjs

```bash
pnpm run maintenance -- <product-id> on|off|status [--env <name>]
pnpm run maintenance -- --all status
```

Flips a product's maintenance kill-switch in the gateway's `CONTROL_KV` with the wrangler command
the manifest's `maintenanceCommand` renders, then reads `status` back. `--env` defaults to
`production`; a deployed environment needs `wrangler login`. `--all` is accepted only with `status`.

---

## CI Scripts

All in `scripts/ci/`. `run-oracles.mjs` is `pnpm run oracles:run`, every oracle
`.github/ci-oracles.json` lists; `run-e2e.mjs` is `pnpm run test:e2e:apps`; `wait-for-healthy.sh`
probes a deployed health endpoint; `main-red.mjs` keeps one issue per workflow that is red on
`main`; `prune-actions-caches.sh` keeps the Actions cache under its cap.

`repo-protect.mjs` (`pnpm run repo:protect`) applies
[`.github/rulesets/main.json`](../.github/rulesets/main.json) through `gh api`, updating the ruleset
of that name in place, or creating it.

---

## D1 Migration Scripts

All in `scripts/db/`. See the [D1 Migrations Guide](../docs/d1-migrations.md) for the full account.
`migrate-local.mjs` (`pnpm run db:migrate:local`) applies every D1 worker's migrations locally and
skips a folder that has not changed. Point-in-time recovery is D1 Time Travel:
`npx wrangler d1 time-travel info|restore <database>`.

---

## The MCP server

`scripts/mcp/mcp-server.mjs` (`pnpm run mcp:serve`, newline-delimited JSON-RPC 2.0 on stdio) exists
so a harness learns the oracles exist when it connects, rather than by reading and remembering a
document. **Nothing it offers is a hand-written list** — a hand-maintained enum would name a deleted
script the first time one was renamed:

| Surface         | Derived from                                       | Rule                                                             |
| --------------- | -------------------------------------------------- | ---------------------------------------------------------------- |
| `run_oracle`    | root `package.json`                                | every script ending `:check`, plus `check:product-wiring`        |
| `run_generator` | root `package.json`                                | every `gen:*` script except the `gen:product` scaffolder         |
| `run_tests`     | `pnpm-workspace.yaml`                              | every workspace that defines a `test` script, plus `<all>`       |
| `repo_state`    | [`dev/session-context.sh`](dev/session-context.sh) | worktree identity, provisioning state, dev-slot owner, last cost |
| prompts         | each skill's `SKILL.md` under `.agents/skills`     | front-matter `name` + `description`, body as the prompt          |

**The destructive scripts are unreachable by construction.** `tools/call` spawns
`pnpm run <script>` and nothing else, and `<script>` is validated against the derivation rules
first. They select only `*:check`, `gen:*` and per-workspace `test`, so `reset:*`, `deploy`,
`repo:protect` and `maintenance` cannot be reached, and `mcp:check`'s M5 fails a widening. That is
why a script that mutates, or is not deterministic, must never be named `*:check`.

**Which tree.** A stdio server cannot see its caller's cwd, so every tool takes an optional
absolute `cwd` anywhere in a worktree and runs at that worktree's top; without one it runs where the
server was launched. Either must share this repository's git common dir, or the call is refused with
`isError`. Every answer's first line is `answered for: <tree>`, and `repo_state` runs that tree's own
`session-context.sh`.

**Which names.** The enums in `tools/list` are read once, at start. A call is checked against the
tree it **targets**, read when the call arrives, by the same rules: a name only the caller's worktree
declares runs there, and one that tree does not declare is refused with `isError` before `pnpm` is
spawned. `mcp:check`'s M9 drives every tool from a foreign directory and expects refusals that run
nothing.

Which harness reads which config file is in [.agents/README.md](../.agents/README.md).

---

## Related Documentation

- [Main README](../README.md) - Project overview and setup
- [SECURITY.md](../SECURITY.md) - Authentication architecture
- [CI/CD docs](../docs/CI_CD.md) - Pipeline and ruleset
- [D1 Migrations Guide](../docs/d1-migrations.md) - Database migration management
