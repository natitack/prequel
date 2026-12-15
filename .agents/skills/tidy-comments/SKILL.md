---
name: tidy-comments
description: >-
  Bring one area's code comments (a workspace, a directory, a batch of files) under
  docs/code-comments.md: delete history, dates, issue numbers, incident stories, orders to the
  reader and capitals for emphasis; condense the rest to the reason the code cannot show; then arm
  the area. Changes comments only, proved by --same-code. Use when comments:check fails or notices,
  or a file reads like a history lesson. Trigger: "tidy comments", "clean up the comments",
  "condense the comments", "comments:check is failing", "too many comments", "strip the history
  from the comments".
allowed-tools: Bash, Read, Edit, Write, Glob, Grep
---

# Tidy comments

[docs/code-comments.md](../../../docs/code-comments.md) says what a comment may say: a contract, a
why, a consequence, a pointer, a directive or a `TODO(#N):`. This skill is how to rewrite existing
comments to that standard without changing a byte of code. Work on one area per PR.

## 1. Measure

```bash
pnpm run comments:check -- --report                 # per-area density and K-rule counts
pnpm run comments:check -- --strict <path> --json   # every finding under <path>
```

Write down the area's comment and code line counts. They are the "before" in the PR body.

## 2. Rewrite, file by file

Read the whole file first, so you know what the code already says. Then for each comment:

1. **Delete it** if it restates the next line, tells history (what it used to be, which PR, why it
   moved), carries a date, run id or measurement story, tells how a bug was found, or orders the
   reader about. Delete issue numbers that are not `TODO(#N):`.
2. **Otherwise condense it** to the one or two sentences the reader of the code needs and cannot
   see: why this and not the obvious alternative, or what breaks if it changes. Present tense,
   identifiers in backticks, no capitals for emphasis, no "we".
3. **Keep, untouched:** directives (`eslint-disable…`, `@ts-expect-error`, `//nolint`,
   `# shellcheck`, `prettier-ignore`, `c8 ignore`), JSDoc type tags in `.mjs`
   files, and a license header.
4. **A long account worth keeping** goes into the doc that owns the topic, within that doc's
   budget (`doc-weight:check`), and the comment becomes a one-line pointer. Most long comments are
   history and need no new home.

Before deleting a comment that names a doc heading, a step name or a marker, `git grep` the quoted
text: a test may assert it.

A file that still exceeds the density after the cuts has comments that each earn their place, or
code that is too clever. Either is worth saying in the PR; the floor is 4 lines whatever the size.

## 3. Prove only comments changed

```bash
pnpm run comments:check -- --same-code origin/main <path>   # must print ✓
npx eslint <changed .ts/.mjs files>                         # an emptied `catch {}` fails no-empty
pnpm run format:check
pnpm --filter <workspace> test                              # and typecheck, where a test greps text
```

`--same-code` compares every changed file's code, comments removed, with its merge base with
`origin/main`, and fails on any other change or a removed directive. Run it before touching the ledger, since a JSON edit
outside `$comment` counts as code.

`--same-code` ignores whitespace, so a `catch { // reason }` collapsed to `catch {}` passes it. ESLint
is what catches that: keep a one-line reason in every empty block.

**When the agent guard refuses a file, stop on that file and report it.** A guarded file is a
person's to change. Rebuilding the path from pieces, or
switching tools until one gets through, is the same refused change.

## 4. Check the area is armed

With no `comments.armedAreas` in `config/doc-oracle.json`, every file is already armed. While a
rollout keeps that list, add the area's path to it. Then:

```bash
pnpm run comments:check     # blocks K1-K10 on every file under the area
```

## 5. Report

In the PR body: the area's comment and code lines before and after, the files rewritten, every
account moved into a doc, and any comment that a test asserted and why it was kept.
