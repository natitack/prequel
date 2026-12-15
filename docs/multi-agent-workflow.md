# Multi-Agent Workflow

Several agents, and people beside them, work in this repository at once, each in its own git
worktree. They share one object store, one `origin`, one Cloudflare account and one machine. This
page is the long form of
[AGENTS.md § Multi-Agent Worktree Contract](../AGENTS.md#multi-agent-worktree-contract);
[git-workflow-guide.md](./git-workflow-guide.md) covers branches, commits and pull requests for a
single stream of work.

---

## The worktree contract

**Work in a worktree.** Create one before the first edit. `worktree:new` creates and provisions it
in one step and prints its path on stdout and nothing else:

```bash
pnpm run worktree:new <slug> --branch <prefix>/<slug>
cd "$(pnpm run --silent worktree:new <slug>)"     # idempotent: reuses one that exists
```

`--detach` makes a throwaway checkout with no branch; `--base <ref>` branches from something other
than `origin/main`; an existing branch name is checked out rather than recreated, which is how work
that already has commits resumes. To work on an open pull request, name its branch: a branch that
exists only on `origin` is fetched and tracks `origin/<branch>`, so a plain `git push` updates the
PR.

**After switching branches inside a worktree, run `pnpm run worktree:init`.** `@workers/*` resolve
through `./dist`, so a switch that changes `packages/*/src` leaves every worker reading the previous
commit's build until something rebuilds it. The session-start hook and the MCP `repo_state` tool
warn when a built `dist/` is older than its source.

**Never switch to `main`.** In a worktree git refuses it, since the branch is checked out elsewhere.
In the main checkout it succeeds, and drags whatever someone else is doing onto another branch. The
agent guard refuses it ([agent-safety.md](./agent-safety.md#what-the-guard-refuses)).

| Instead of                                             | Do                                                                   |
| ------------------------------------------------------ | -------------------------------------------------------------------- |
| `git checkout main && git pull` before new work        | `git fetch origin main && git switch -c <prefix>/<slug> origin/main` |
| `git checkout main` to see what landed                 | `git fetch origin main && git log --oneline origin/main`             |
| `git pull` in the main checkout                        | `pnpm run main:sync`, from any worktree                              |
| `git checkout main && git branch -d <b>` after a merge | `pnpm run worktree:remove <slug>`, from where you are                |

`pnpm run main:sync` (`scripts/dev/main-sync.sh`) is the one way to move the main checkout: it
refuses unless that checkout is on `main` with no change to a tracked file, and only fast-forwards
it to `origin/main`.

`git -C <path>` is not a way round any of this. The hazard is touching a checkout you do not own,
and `git -C <main-checkout> checkout main` removes the error that would have stopped you.

---

## Where worktrees live

Under the root `$XDG_DATA_HOME/prequel/worktrees` (`~/.local/share/prequel/worktrees` when
`XDG_DATA_HOME` is unset), at `<root>/<repo>/<slug>/<repo>`, where `<repo>` is the main checkout's
directory name. That shape is the one Zed's worktree picker makes, so the picker and `worktree:new`
produce the same tree. `wt_worktree_root` and `wt_dest` in `scripts/lib/worktree.sh` are the one
definition, and `pnpm run worktree-root:check` asserts that every harness adapter and doc agrees
with it.

**Outside the checkout, on purpose.** A tree inside the repository is a full copy of it that every
tool walking the tree (ESLint, Prettier, editors' file watchers, the doc oracles) would need its own
fence against. Outside, no tool needs one. `$XDG_DATA_HOME` rather than the cache directory, because
a worktree holds uncommitted work. In the dev container that path is on the `data` volume, so a
rebuild keeps every branch in flight ([devcontainer.md](./devcontainer.md#what-survives-a-rebuild)).

### What each harness does if it creates the worktree

| Harness     | Native worktree command | Where it puts one    | What happens here                                        |
| ----------- | ----------------------- | -------------------- | -------------------------------------------------------- |
| Zed         | yes                     | `../worktrees`       | Linked to the root ([zed.md](./zed.md#worktrees))        |
| Claude Code | yes                     | `.claude/worktrees/` | Its `WorktreeCreate` hook runs `worktree-new.sh` instead |
| OpenCode    | no                      | n/a                  | Runs `worktree:new` as AGENTS.md says                    |

`.claude/worktrees/` stays in `.gitignore`, `.prettierignore` and `eslint.config.js` as a backstop,
because Claude Code's subagent isolation hardcodes that path.

Through the hook, `EnterWorktree` creates a provisioned tree at the one layout. `ExitWorktree` with
`action: "remove"` cannot verify a tree outside `.claude/worktrees/`: exit with `action: "keep"`,
then run `pnpm run worktree:remove <slug>`, which names uncommitted changes and unpushed commits
rather than discarding them.

A harness that confines writes to the project root measures that root from its working directory,
so a session launched inside the worktree needs no extra grant.

---

## Finishing a worktree

Nobody removes the worktree they are standing in: its shell, harness and language servers all have
it as their working directory. So finishing is two acts.

**The session marks it.** From inside the tree, `pnpm run worktree:remove <slug>` runs the checks a
removal would (nothing uncommitted, every commit on a remote or in a merged pull request), writes a
done-marker in the tree's git directory, and exits 0. `--force` marks a tree whose work is to be
discarded. A new commit takes the mark back.

**The sweep removes it.** `pnpm run worktree:prune` runs from outside: by hand, and in the
background at most hourly whenever a worktree is made and when the container starts. `--dry-run`
prints what it would do. It removes a tree when one of these holds:

| The tree is finished when                               | Why that is safe                                 |
| ------------------------------------------------------- | ------------------------------------------------ |
| It carries a done-marker, and `HEAD` has not moved      | The session that owned it said so                |
| A merged pull request from its branch contains its tip  | The work is on `main`; the local branch goes too |
| It has no commits of its own and has sat idle for a day | There is nothing in it                           |
| Nothing has moved it for seven days                     | Nobody is coming back to it; its branch is kept  |

and only when no process lives in it and no dev slot is leased to it. The seven-day rule takes a
tree whatever it holds: uncommitted changes are discarded, and commits stay on its branch (a
detached tree's go to `kept/<slug>`). `WORKTREE_STALE_DAYS` and `WORKTREE_IDLE_HOURS` move the
windows. A squash merge is why the pull request is consulted: a squashed branch is never an ancestor
of `origin/main`.

`pnpm run worktree:remove <slug>` from another tree removes at once, and refuses a tree a process
lives in unless given `--force`. `pnpm run worktree:list` shows every tree with its state.

---

## Worktree setup

`pnpm run worktree:init` is idempotent and safe to re-run. `worktree:new` runs it in the foreground;
`.husky/post-checkout` runs it in the background for a tree anything else made, such as an editor's
picker. Run it yourself whenever a tree's state is in doubt: it waits for a run already in flight,
then reports.

A new worktree has every tracked file and nothing else. What it lacks, and where each piece comes
from:

| Missing            | Why it matters                                                                 | Provided by                                        |
| ------------------ | ------------------------------------------------------------------------------ | -------------------------------------------------- |
| Husky's hook shims | `core.hooksPath` points at them and husky gitignores them: commits run no hook | `worktree:init`                                    |
| `node_modules/`    | Everything                                                                     | `worktree:init` (`pnpm install --frozen-lockfile`) |
| `packages/*/dist`  | Workers resolve `@workers/*` through `./dist`                                  | `worktree:init` (turbo, usually a cache restore)   |
| `.dev.vars`        | Each worker's local secrets                                                    | `pnpm run dev`, which generates them               |
| `.wrangler/state`  | Local D1 and KV                                                                | `pnpm run dev`, or `pnpm run reset:local`          |

**The exit code is the contract.** A non-zero exit from `worktree:init` or `worktree:new` means the
tree is not provisioned; run `pnpm run worktree:init` inside it before anything else. The progress
lines on stdout are for people. `pnpm install hit ERR_PNPM_EACCES … retrying` is an expected race
on the dev container's bind mount, retried a bounded number of times, not a failure.

### `core.bare` is per-worktree

`worktree:init` enables `extensions.worktreeConfig`, which lets each checkout carry its own absolute
`core.hooksPath` (below). With that extension on, `core.bare` becomes a per-worktree setting, and
git may write `bare = true` into the shared config. A checkout that has not pinned
`core.bare = false` then answers every command with `fatal: this operation must be run in a work
tree`. `worktree:init` pins it in each tree, and `hooks:check` fails when a checkout does not resolve
as a work tree. The repair:

```bash
git config --worktree core.bare false   # this checkout, now
pnpm run worktree:init                  # pins it for good
```

### Which hook actually runs

`core.hooksPath` is husky's generated shim directory, a relative path stored once in the shared
config. Git resolves a relative `core.hooksPath` against the working directory of the process
running the hook. `git push` does not need a work tree and does not change directory first, so a
push of a worktree started from another checkout can run that other checkout's `.husky/pre-push`
against this tree's files. Nothing in the output says so: only the stage list is the other
checkout's.

Two things close it, and `pnpm run hooks:check` asserts both:

- `worktree:init` pins an absolute, per-worktree `core.hooksPath`, which resolves the same from any
  directory. It must be per-worktree: an absolute shared value would pin every checkout to one
  tree's hooks.
- Both hooks compare their own path with `$(git rev-parse --show-toplevel)/.husky/` and re-execute
  the work tree's own copy when they differ, which covers a tree that is not provisioned yet.

When it fires, the hook prints `pre-push: git resolved this hook inside …`. To ask where git would
look right now:

```bash
git rev-parse --git-path hooks/pre-push   # absolute and inside this worktree is correct
```

---

## What is shared and what is not

| Resource                            | Scope             | Notes                                                                                                              |
| ----------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| Dev ports (worker, inspector, Vite) | per-worktree slot | `pnpm run dev` leases a slot that shifts every port by 1000 × slot, so up to three stacks run at once              |
| Dev-slot leases                     | shared            | A lease whose process or worktree is gone is reclaimed. `pnpm run dev:slots` lists them; `DEV_SLOT=<n>` forces one |
| Front door (port 1900)              | shared            | One router for every slot; a slot above 0 is addressed as `<product>.s<n>.localhost:1900`                          |
| turbo cache                         | shared            | Deliberate. Never set `TURBO_CACHE_DIR`                                                                            |
| pnpm store                          | one per device    | pnpm hardlinks only within one filesystem, so the checkout and the worktree root each have their own               |
| Playwright browsers                 | shared            | Content-addressed by revision, read-only during a run                                                              |
| `/tmp`                              | shared            | Use `mktemp`: a fixed path collides across agents                                                                  |
| Cloudflare account                  | shared            | Every deployed worker, D1 database and KV namespace, including `CONTROL_KV`'s maintenance switches                 |
| wrangler dev registry               | per-worktree      | `scripts/dev/dev-worker.mjs` points `WRANGLER_REGISTRY_PATH` at this tree's own and refuses an inherited one       |
| `.wrangler/state` (local D1, KV)    | per-worktree      | `--persist-to` is relative                                                                                         |
| `.dev.vars`                         | per-worktree      | Generated and gitignored                                                                                           |
| GitHub issues                       | shared            | The tracker lives outside the tree ([git-workflow-guide.md](./git-workflow-guide.md#issue-lifecycle))              |

### Process isolation

`dev-kill.sh` and `dev-start.sh` touch only processes owned by the worktree they run in. Ownership
needs two filters, in [`scripts/lib/worktree.sh`](../scripts/lib/worktree.sh):

1. `/proc/<pid>/cwd` must resolve to this worktree, by longest-prefix match over
   `git worktree list`, since the main checkout's path can be a prefix of a worktree's.
2. `comm` must be a real dev binary, never a shell: agent command lines mention `workerd`
   constantly, so matching on the command line would catch them.

Both fail closed: an unreadable `/proc` entry means not mine. A foreign process is reported with its
worktree and branch, never killed. There is no lock file for the ports: a listening socket already
is the lease, and it cannot go stale.

---

## See also

- [AGENTS.md § Multi-Agent Worktree Contract](../AGENTS.md#multi-agent-worktree-contract), the short form
- [git-workflow-guide.md](./git-workflow-guide.md): branches, commits, pull requests, issues
- [troubleshooting.md](./troubleshooting.md#local-development): ports and dev slots
