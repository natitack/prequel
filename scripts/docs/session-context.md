# `session-context.sh`, in depth

The rules are in [scripts/README.md § session-context.sh](../README.md#session-contextsh). This file
carries the testing seams and the two design constraints that decide what the hook may do.

## The staleness reading repairs nothing, and that is the point

The hook entry in `.claude/settings.json` runs
`"$CLAUDE_PROJECT_DIR/scripts/dev/session-context.sh"` — that checkout's **own** copy — so a tree old
enough to be worth warning about is, by construction, old enough not to carry the warning. What the
reading does is bound the problem going forward: the _next_ improvement to these warnings is one a
stale tree is **told** it is missing, so the hook's silence stops reading as a clean bill of health.

Three properties of it are load-bearing:

- The blob is hashed and compared, **never run, sourced or expanded**. A hook that re-executed a copy
  of itself out of a ref would be running unreviewed code at every session start, which is why the
  repair stops at a warning.
- Blob identity is a **separate** reading from commit distance. A checkout can be sixty commits
  behind with this file untouched, and then there is nothing to say.
- It is silent whenever there is nothing to compare — no `origin/main` ref, no such path on it, or no
  copy in this tree. Cannot-compare is not a finding, and a line printed every session is one nobody
  reads.

One `rev-parse` and one `hash-object`, both provably read-only, no network.

## Two suites, two halves

- `scripts/__tests__/session-context.test.sh` — a shell suite with its own `ci.yml` step. Owns the
  envelope, the 10s budget, the transcript read, the staleness distance and the blob-identity reading.
- `scripts/dev/__tests__/session-context.test.mjs` — runs under `pnpm run test:scripts`. Owns the
  three older branches plus worktree identity.

**Identity is pinned from a private repo, not from the tree the suite sits in.** `wt_init` reads
`git rev-parse --show-toplevel` and `git worktree list --porcelain` from the hook's own working
directory, so a throwaway `git init` _is_ a main checkout and a worktree of it _is_ a linked worktree
— no third seam, and nothing a real session can be lied to by. A suite that asserts `MAIN CHECKOUT`
against its own checkout is green in CI and red for every agent, since AGENTS.md mandates a worktree;
and a fixture worktree registered in the shared repo is seen by every agent, and outlives a run
killed before teardown.

## The seams

All three exist for those suites and for nothing else, and none may make the hook lie in a real
session.

| Variable                          | Replaces                                                | Blast radius                                                                    |
| --------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `SESSION_CONTEXT_TRANSCRIPT_ROOT` | the real transcript directory                           | the session-cost reading only                                                   |
| `SESSION_CONTEXT_FIXTURE_ROOT`    | the root the provisioning and dev-slot branches inspect | exactly those two branches — identity still reads the real root and branch name |
| `SESSION_CONTEXT_FAKE_DEV_PORTS`  | raw `ss`-style output, in place of a real socket scan   | the dev-slot branch; a real listening port in CI is a flake risk                |

`SESSION_CONTEXT_FIXTURE_ROOT` is what lets a CI main checkout reach code paths otherwise gated on
`WT_ROOT = WT_MAIN` — the hook behaves as if it were a linked worktree rooted there.
