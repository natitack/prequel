# Executable oracles

The full account of every automated check that constrains this repository: what each one catches,
why it exists, and how to fix what it reports. [AGENTS.md](../AGENTS.md#executable-oracles) carries
the **index**, one line per oracle, because it is loaded into every agent session and pays for its
own size on every turn.

Two rules keep the pair honest, both enforced by `pnpm run oracles:check`: every oracle that runs in
a gate is named in AGENTS.md's index (**O2**), and every oracle named there has a `###` section here
whose body names its alias (**O4**). Write both in the same commit. The steps for adding an oracle,
and the standing exemptions for scripts that are not oracles, stay in
[AGENTS.md § Adding New Oracles](../AGENTS.md#adding-new-oracles), the file `oracles:check` reads.

Keep a section short: what it catches, the command, and how to fix it. Where the hook runs each one,
and why, is [pre-push-gate.md](./pre-push-gate.md).

---

## Hard gates

These block a push, run in CI, or both.

### TypeScript strict

**Run it** `pnpm run typecheck`

Type errors and missing imports, in every workspace's `tsconfig.json` (source and tests). The hook
runs `turbo run typecheck --affected`; CI runs it whole.

### ESLint (type-aware)

**Where** CI: `pnpm run lint` (whole repo, required); local: `lint-staged` at pre-commit

Floating promises, misused promises, unused variables, `console.log` in production code, React hook
dependencies. Why it is shaped as it is: [eslint-configuration.md](./eslint-configuration.md).

### Coverage thresholds

**Run it** `pnpm run test:coverage` (CI only; local runs are without coverage)

Untested code below a workspace's floor. Floors live in each workspace's vitest config and nowhere
else; [Coverage floors](#coverage-floors) holds them to their ledger. Fix it with a test that pins
behaviour, never by lowering the floor ([testing-conventions.md](./testing-conventions.md)).

### Knip

**Run it** `pnpm run knip` (whole repo, CI only)

Dead exports, unused files and unused dependencies. Delete what it names; an entry in `knip.jsonc`
needs a reason beside it.

### Syncpack

**Run it** `pnpm run syncpack:check`

One dependency at different versions across workspaces, or outside the range policy of
`.syncpackrc.json`. `pnpm exec syncpack fix` aligns them; the pinned groups and their reasons are in
[versions.md](./versions.md).

### Install scripts

**Run it** `pnpm run install-scripts:check`

| rule | what it refuses                                                         |
| ---- | ----------------------------------------------------------------------- |
| I1   | a `pnpm-workspace.yaml` with no `allowBuilds` map of name to true/false |
| I2   | a map whose keys are not sorted                                         |
| I3   | a key naming a package `pnpm-lock.yaml` does not install                |
| I4   | a `pnpm` block in the root `package.json`, which pnpm does not read     |

pnpm runs a dependency's install scripts only when `allowBuilds` says `true`, and a dependency with
a build script and no entry fails the install. So adding a dependency that needs a build adds its
name there in the same commit: `true` to run it, `false` to record it was reviewed and refused.

### Prettier

**Run it** `pnpm run format:check` (fix: `pnpm run format`)

Formatting drift. The hook checks the changed files; CI checks every glob the script names.

### Bundle size

**Run it** `bash scripts/oracles/check-bundle-size.sh` (CI only)

A worker bundle over Cloudflare's 10 MB limit, measured with `wrangler deploy --dry-run`. The upload
would fail at deploy time, after merge; this fails it before.

### Migration safety

**Run it** `bash scripts/oracles/validate-migrations.sh`

Unacknowledged destructive SQL (`DROP`, `DELETE FROM`) in any worker's `migrations/`, a migration
filename out of sequence, and a `.down.sql` with no pair. A migration applies once and cannot be
recalled, so the check blocks locally. The narrower `check-migration-safety.sh` it calls is not the
gate; this script is.

### Migration indexes

**Run it** `pnpm run migration-indexes:check`

A table rebuilt by create-copy-drop-rename losing its indexes. SQLite cannot drop `NOT NULL` with
`ALTER TABLE`, so a rebuild copies into a new table, drops the old and renames; `DROP TABLE` takes
the indexes with it, and every scan becomes a full scan. Recreate each index after the rename.

### Public-apps drift

**Run it** `pnpm run public-apps:check` (regenerate: `pnpm run gen:public-apps`)

`config/public-apps.json`, the list of publicly reachable workers the smoke checks read, out of step
with the product manifest.

### Topology drift

**Run it** `pnpm run topology:check` (regenerate: `pnpm run gen:topology`)

`config/product-topology.json` stale. It is the join of the product manifest and every
`wrangler.toml` (ports, deploy order, databases, realms) that bash, the deploy script and Actions
read without a TypeScript build, so a stale file skips a worker silently.

### SPA asset headers

**Run it** `pnpm run spa-headers:check` (regenerate: `pnpm run gen:spa-headers`)

Security headers missing from what Cloudflare's static-asset server answers. A SPA worker serves
`/`, `/index.html` and `/assets/*` before the Worker runs, so `spa-host`'s `secureHeaders()` never
sees them and the generated `_headers` file is what carries the CSP. Also fails on an inline
`<script>` in an `index.html`, which that CSP would block.

### App icons / PWA

**Run it** `pnpm run app-icons:check` (regenerate: `pnpm run gen:app-icons`)

A product's favicon, home-screen icons or web manifest missing or out of step with its manifest
`brand` block; an `apple-touch-icon.png` that kept its alpha channel (iOS composites it onto black);
a raster at the wrong size or edited since generation; a `public/theme-boot.js` that does not match
`themeStorage`. It reads PNG headers and `config/app-icons.lock.json`, not pixels, so look at the
artwork after a geometry change.

### KV-namespace drift

**Run it** `pnpm run kv-namespaces:check`

KV bindings in `wrangler.toml` drifting from `config/kv-namespaces.json`, two environments sharing
one namespace, or the top-level (local) block naming a deployed namespace, which a bare
`wrangler kv key put` without `--env` would then write to. See
[kv-namespace-setup.md](./kv-namespace-setup.md).

### D1 database identity

**Run it** `pnpm run d1-databases:check`

A `database_name` claimed by two environments, or a binding whose name addresses a different
database than its environment should. Databases are bound by name and provisioned by wrangler, so
the name is the identity ([d1-migrations.md](./d1-migrations.md)).

### Product wiring

**Run it** `pnpm run check:product-wiring` (`-- --only C2` for one check; a space, not `=`)

A product declared in the manifest but not wired everywhere it must be: unregistered in the
products barrel (C1), a realm with no auth D1 binding (C2), manifest, wrangler and vite disagreeing
on a port or name (C5), stale topology (C7), a duplicate maintenance key (C8), a missing workspace
script (C11), a worker outside type-aware lint (C12), a port claimed twice (C14), a deployed env
block inheriting rather than stating `workers_dev` and `preview_urls` (C16, C17), a root-absolute
asset URL in an `index.html` that `public/` lacks (C19, since `spa-host` answers a missing asset with
the app shell and a 200), a worker whose `dev` script bypasses `scripts/dev/dev-worker.mjs` (C21), a
local D1 with no `db:migrate:local` (C22), and a `[secrets] required` list that disagrees with what
`wrangler dev` must bind (C24). Each failure names its fix.

### Auth origins

**Run it** `pnpm run auth-origins:check` (`-- --json` for machine output)

A product serving its SPA on an origin its own Better Auth rejects. Routing decides which hosts reach
a product and `trustedOrigins` decides which may sign in; when they disagree the gateway answers its
own SPA with `403 INVALID_ORIGIN`, which a cookieless probe never sees. **A1** a wildcard domain
states `trustSubdomainOrigins`; **A2** the wildcard origin is trusted exactly when that flag is
true; **A3** a pattern containing `*` contains `://`.

### Required-secrets

**Run it** `pnpm run secrets:check`

A secret the manifest requires for a worker that the local stack's generated `.dev.vars` or the
deploy script would not set, which surfaces only as a 503 from `envValidator()` on the first
request. The names come from the manifest, never from a hand-kept list.

### Reusable-workflow inputs

**Run it** `pnpm run workflow-inputs:check`

A `workflow_call` mis-wiring, which GitHub reports as a `startup_failure` with no jobs and no log on
the caller. **W1** every `inputs.X` a callable workflow reads is declared; **W2** every caller's
`with:` key is declared by the callee; **W3** every required input with no default is passed.

### Workflow permissions

**Run it** `pnpm run workflow-permissions:check` (`-- --json` for machine output)

A job whose `permissions:` block does not admit what its steps need: a tokenless `actions/checkout`
without `contents` (P1), a `github-script` or a `node` step given the token that writes issues,
reactions or pull requests without that scope (P2, P3), or a `gh` command without its scope (P4).
It reads the modules a step runs, so a read-only job loads no write call.

### Workflow timeouts

**Run it** `pnpm run workflows:check`

An Actions job with no `timeout-minutes`, which inherits GitHub's six-hour default and can hold a
runner that long. A job that only calls a reusable workflow is exempt; the callee's jobs bound it.
The sizing rules are listed in the script's header.

### Workflow size

**Run it** `pnpm run workflow-size:check`

A workflow file or block scalar past the largest size GitHub is known to accept. Past it the
workflow stops existing: each push yields a run with no jobs and the file path for a name, while
`CI Status Check` stays green. **Z1** caps the file, **Z2** a block scalar in a workflow or composite
action; above 90% of a bound prints a notice. Move a long script into `scripts/ci/`.

### Workflow expressions

**Run it** `pnpm run workflow-expressions:check`

| rule | what it refuses                                                 |
| ---- | --------------------------------------------------------------- |
| X1   | an empty or whitespace-only `${{ }}`                            |
| X2   | a `${{` that nothing closes                                     |
| X3   | `<cond> && <falsy> \|\| <x>` — the falsy operand is unreachable |
| X4   | a composite action naming `secrets`, `vars`, `needs` or `jobs`  |

GitHub expands `${{ … }}` anywhere in the file, a `run:` comment included, and an expression it
cannot parse makes the file unregisterable with the silent signature of
[Workflow size](#workflow-size). `&&` and `||` return an operand, so `A && '' || B` is always `B`:
put the value that must be reachable in the `&&` position and invert the condition.

### Workflow shell quoting

**Run it** `pnpm run workflow-shell:check`

A `run:` step that hands bash a single-quoted script which a character inside the script ends, such
as an apostrophe in a comment inside `node -e '…'`; bash runs the rest as commands and `bash -n`
cannot see it. **S2** refuses a `turbo run` with no `--concurrency`; **S3** a `| tee` without
`pipefail`, which reports tee's exit rather than the command's.

### Workflow hardening

**Run it** `pnpm run workflow-hardening:check`

| rule | what it refuses                                                                           |
| ---- | ----------------------------------------------------------------------------------------- |
| W1   | an external `uses:` that names a tag or branch rather than a 40-hex commit                |
| W2   | a workflow an event starts with no top-level `permissions:` block                         |
| W3   | a `run:` or `script:` body that interpolates a string dispatch input or event-author text |

A tag can be moved by its owner, so write `uses: owner/repo@<sha> # v1.2.3`; Dependabot updates both.
A job with no block takes the repository default, which no file records. An interpolated value is
code by the time the shell reads it: bind it under `env:` and read the variable.

### Design-token drift

**Run it** `pnpm run tokens:check` (`-- --only T1` for one check)

UI source off the design system's vocabulary: a stock or bare radius that ignores the user's radius
preference (T1), an arbitrary radius (T2), a literal neutral step where a role token exists (T3),
and a colour utility naming a colour no token declares, which Tailwind silently drops (T4). Every
expected set is derived from `packages/react-ui/src/styles/tokens.css`. `lab/ui` is in scope.

### Preview coverage

**Run it** `pnpm run preview-coverage:check` (`-- --json` for machine output)

A component `@workers/react-ui` exports with no preview in the design lab, or a preview naming an
export that is gone. The expected set is derived from the package's export clauses.

### Documentation rot

**Run it** `pnpm run docs:check` (`-- --only D5` for one check; a space, not `=`)

A doc that would mislead its next reader: `npm` in a pnpm repo or a script that does not exist
(D1, D2), a path not in the tree (D3), a symbol no longer exported from the barrel it names (D4), a
dead relative link or heading anchor (D5), a colour scale that no longer exists (D6), a coverage
threshold quoted wrong (D7), a test or file count in prose (D8), a workspace missing from
[docs/README.md](./README.md) (D9), a product count that no longer matches the manifest (D10), a
stale ledger entry or suppression in `config/doc-oracle.json` (D11, D12), an always-loaded file over
its byte budget (D13), and a table row with the wrong number of cells (D14).

### Doc weight

**Run it** `pnpm run doc-weight:check` (`-- --only L1`; `-- --report` for the ranked worklist)

What a doc costs to read, where Documentation rot asks whether it is true. **L1** a file over its
class ceiling: 32 KiB for a file a norm makes an agent read whole (a workspace `README.md`, a
`SKILL.md`), 64 KiB for a reference doc. **L2** a workspace `docs/` file no link reaches from its
README. **L4**, **L5** a document describing its own earlier versions, or a changelog section.
**L6** `docs/<workspace>/` that belongs in the workspace. **L7** an area's total bytes and file
count against `weight.areas`, so splitting a file to pass L1 fails here. **L8** a `docs/` file under
3 KiB. **L9** a plan in the tree. **L10** two files sharing a copied paragraph. **L11** a measured
series in a doc.

A change that grows a file or an area must leave headroom under its ceiling (`weight.headroom`), so
two changes that each fit cannot put `main` over. The procedure that clears all of them is the
[`tidy-docs` skill](../.agents/skills/tidy-docs/SKILL.md).

### Code comments

**Run it** `pnpm run comments:check` (`-- --changed <base>`; `-- --report`; `-- --same-code <ref>`)

Comments that break [code-comments.md](./code-comments.md), read by a real lexer
(`scripts/lib/comments.mjs`) over every tracked source, shell, YAML, TOML and hook file. **K1** a
comment block over 8 lines; **K2** comments over the larger of 4 lines and 10% of the code; **K3** a
date or run id; **K4** history; **K5** an issue number outside `TODO(#N):`; **K6** an incident
story; **K7** an order to the reader; **K8** capitals for emphasis; **K9** a to-do with no issue;
**K10** a comment line over 100 columns. `--same-code <ref>` fails a cleanup that changed anything
but comments. The procedure is the
[`tidy-comments` skill](../.agents/skills/tidy-comments/SKILL.md).

### File encoding

**Run it** `pnpm run encoding:check`

A tracked text file carrying a control byte other than tab, LF or CR. One NUL makes `grep -I` skip
the file and `git diff` call it binary, so nothing that touches it shows a diff. Write `\u0000` where
a NUL is meant.

### tsconfig claims

**Run it** `pnpm run tsconfig:check` (`--verbose` prints the claim table)

A source file no `tsconfig.json` in its own workspace claims. tsserver and typescript-eslint walk up
to the nearest config that includes a file, so a file dropped from `include` is silently checked
against another workspace's settings. Also fails a root `tsconfig.json` that claims anything, a
build whose incremental state lives outside turbo's cached `dist/`, and a `typecheck` script that
compiles only `tsconfig.build.json`, which leaves tests uncompiled.

### Merge-gate name

**Run it** `pnpm run gate-name:check`

The required status check becoming unproducible: renaming the job whose `name:` is
`CI Status Check`, which `.github/rulesets/main.json` requires, or adding a `paths:` filter to
`ci.yml`, after which some pull requests get no check run at all. Either fails open: a pull request
waits forever on a check nothing will report.

### MCP wiring

**Run it** `pnpm run mcp:check`

An MCP configuration that stopped working, which nothing notices until a harness connects. **M1**
`.mcp.json`, `.vscode/mcp.json` and `.zed/settings.json` declaring different servers; **M2** an
entry point that does not resolve; **M3** a derived tool naming a `package.json` script that is
gone; **M4** a skill whose front matter stopped parsing; **M5** a derivation rule widened until a
destructive script becomes reachable; **M9** a tool that cannot be pointed at the caller's
worktree.

### Skill stub drift

**Run it** `pnpm run skills:check` (regenerate: `pnpm run gen:skills`)

A `.claude/skills/` pointer stub that no longer matches its `.agents/skills/` source. The stub copies
`description`, which is what a harness matches a request against, so a stale stub routes Claude
Code on different wording. **S1** a source with no stub, or an orphan; **S2** a stub not identical to
the generator's output; **S3** an empty `.agents/skills/`. Why stubs and not symlinks:
[.agents/README.md](../.agents/README.md).

### Coverage floors

**Run it** `pnpm run coverage-floors:check`

A coverage floor moved without its row in `config/coverage-floors.json`, or set in a `package.json`
script rather than the vitest config. A lowered floor would turn lost coverage green, so the ledger
moves with it in a reviewed commit.

### CI test split

**Run it** `pnpm run ci-test-split:check`

A workspace's suite claimed by no CI job, or by two. The root `test` chain is hand-written, so a new
workspace with tests is not picked up by itself. The corpus is every `test:coverage`,
`test:react:coverage`, and the plain `test` of a workspace that declares neither and has test files;
a claim is a `pnpm run <root script>` in a step of `.github/workflows/ci.yml`, followed through
`pnpm run` chains to the `pnpm --filter` or `turbo run --filter` it ends in.

### Oracle wiring

**Run it** `pnpm run oracles:check`

An oracle that runs nowhere, or runs where nothing documents it. **O1** every `*:check` in the root
`package.json` is invoked from `.husky/` or `.github/`, not merely mentioned, unless an AGENTS.md
paragraph exempts it by name; **O2** every gate-wired oracle is named in AGENTS.md's index; **O3** no
index entry gives a `bash scripts/*.sh` command that no gate invokes; **O4** every indexed oracle has
a section here.

### Hook resolution

**Run it** `pnpm run hooks:check`

A push or commit from one worktree running another checkout's hook. `core.hooksPath` is relative and
shared by every worktree, so git resolves it against the process's working directory. It asserts
git's lookup lands in this checkout and that both hooks carry the re-exec guard ahead of their first
cwd-dependent line ([multi-agent-workflow.md](./multi-agent-workflow.md#which-hook-actually-runs)).

### Worktree root

**Run it** `pnpm run worktree-root:check`

Worktrees sent anywhere but the one root outside the checkout. A root inside the checkout needs an
exclusion in every tool that walks the tree, and one missed copy walks every worktree. **W1** every
adapter names the root `scripts/lib/worktree.sh` names; **W2** that root is outside the working tree;
**W3** no tracked markdown sends anyone elsewhere
([multi-agent-workflow.md](./multi-agent-workflow.md#where-worktrees-live)).

### Repository root

**Run it** `pnpm run root-files:check`

A file or directory tracked at the repository root that `config/root-files.json` does not declare
with a reason, or a declaration with nothing behind it. An inert stray file breaks no test, so only
a ledger catches it.

### Scripts layout

**Run it** `pnpm run scripts-layout:check`

`scripts/` drifting flat. The family map is the first table of `scripts/README.md`, exceptions are in
`config/scripts-layout.json`. **L1** an undeclared file directly under `scripts/`; **L2** a directory
with no row, or a row with no directory; **L3** a `check-`, `validate-` or `gen-` file outside its
home; **L4** an unprefixed file in one; **L5** a test outside `__tests__/`, which vitest never
collects; **L6** an oracle no gate runs; **L8** a reasonless entry.

### BDD end-to-end

**Run it** `pnpm run e2e-bdd:check` (`-- --json` for machine output)

A browser test nobody can read as behaviour: a hand-written spec or `test()`, a config not built by
`defineSuiteConfig`, a step outside a page object, a feature step nothing defines or a step nothing
uses, a scenario with no `Then`, an unknown or skipping tag, or a selector in a feature file. Its
rules are E0–E8 in the script.

## Soft gates

These warn or report; none blocks a push or a merge.

### Dependency audit

**Run it** `bash scripts/oracles/check-vulnerabilities.sh`

Known CVEs in production dependencies. Dependabot opens the fix ([versions.md](./versions.md)).

### Complexity metrics

**Where** ESLint's `complexity` and `max-depth` rules

Functions with cyclomatic complexity over 20 or nesting deeper than 4.

### Assertion density

**Run it** `bash scripts/oracles/check-assertion-density.sh`

Test files with few assertions per test case.

### Performance benchmarks

**Run it** `pnpm --filter @workers/shared bench`

Regressions in schema parsing and gateway-token signing.

## Runtime oracles

These run in the deployed system rather than against the tree.

### `envValidator()`

**Where** each worker's `index.ts`, through `applyStandardWorkerMiddleware`

A missing secret or env var, as a 503 naming it on the first request rather than a failure deep in a
handler.

### Zod schemas

**Where** every API boundary, through `zValidator()`

Invalid request and response data. The schemas live in `@workers/shared`, so a worker and its
callers validate against one definition.

## Test oracles

These run inside test suites.

### Property-based tests

**Where** `packages/shared/src/schemas/__tests__/preferences.property.test.ts`,
`packages/react-ui/test/oklch.property.test.ts`

Schema and colour-math edge cases a hand-written example misses.

### Contract mock validation

**Where** `workers/api-gateway-worker/test/contract-mock-validation.test.ts`

A mocked service binding drifting from the real Zod schema, which would let gateway tests pass
against responses the backend never sends.

### Route-group exhaustiveness

**Where** `workers/api-gateway-worker/test/middleware/route-group.test.ts`

A gateway subtree mounted without a route-group classification, which would be denied for every
product, or a route group no path claims. It diffs against Hono's own route table.
