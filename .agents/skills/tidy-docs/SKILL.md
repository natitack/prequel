---
name: tidy-docs
description: >-
  Condense one documentation area (a workspace, root docs/, .agents) instead of splitting it:
  measure it, remove copied passages, cut history and measurement logs, fold fragments back,
  move misplaced files, then lower the area's ceiling. Use when doc-weight:check fails or notices,
  or a doc is too long to find things in. Trigger: "tidy docs", "clean up the docs", "condense the
  docs", "docs are a mess", "too many docs", "doc-weight is failing", "dedupe the docs", "the
  README is over budget".
allowed-tools: Bash, Read, Edit, Write, Glob, Grep
---

# Tidy docs

`doc-weight:check` prices every file (L1) **and** every area (L7). Moving a section into a new file
leaves an area with the same bytes and one more file, so it cannot pass L7. Only removing
something can. This skill is the order in which to remove things. Work on **one area per PR**, so
the ledger change that locks the result in sits beside the edits that earned it.

## 1. Measure

```bash
pnpm run doc-weight:check -- --report     # area table, then the ranked narration list
pnpm run doc-weight:check -- --only L10   # copied passages: file, line, and the other copy
pnpm run doc-weight:check -- --only L11   # measurement logs
pnpm run doc-weight:check -- --only L8    # fragments
```

Write down the area's bytes and file count. They are the "before" in the PR body.

## 2. Cut, in this order

1. **Chronology.** This means what a thing used to do, which PR changed it, fixes that failed, and
   run ids. Delete it; `git log` and the PR keep it. Keep a **rule** a story taught you, stated in
   the present tense.
2. **Measurement logs.** Keep the one figure a rule rests on, with its date, beside that rule.
   Delete tables of dated runs. If the series is worth watching over time, open an issue for
   recording it somewhere other than markdown. Do not keep the table.
3. **Copied passages (L10).** Decide which file **owns** the fact: the workspace whose code makes it
   true, or the root doc for a cross-workspace rule. Keep it there, and replace every other copy
   with a one-line link. Where the copies disagree, check the code or the config before choosing
   one. Disagreeing copies are the defect this rule exists for.
4. **Fragments (L8).** Fold a `docs/` file under 3 KiB into the doc that links it, delete the file,
   and repoint its links.
5. **Index files that only list links.** A `docs/README.md` that repeats the workspace README's
   links, or a register that restates headings word for word, adds a hop and a copy. Delete it and
   link the README straight to the files.
6. **Misplaced files.** A root `docs/` file about one workspace moves to `<workspace>/docs/` and is
   linked from that README (L2). A plan (L9) has its lasting reasons folded into the owning doc,
   its open rows posted on its issue, and is then deleted.

Splitting comes last and only for a **whole topic** a reader of the README can skip. L7 still
prices it, so it never saves bytes.

## 3. Repoint everything that linked in

```bash
git grep -n '<old-file-name>'      # docs, code comments, workflows, config strings
pnpm run docs:check                # D5 catches dead links and anchors
```

Code comments point at a doc's anchor. When a section moves or is deleted, repoint the comment to
the section that now owns the rule, or delete the pointer if the comment already states the rule.

## 4. Lock the result in

L7 fails until the area's entry in `config/doc-oracle.json` `weight.areas` is lowered, and its
message prints the line to write. Copy it in. Never raise an entry to make a push pass. If an area
truly has to grow, the commit that raises it says why.

```bash
pnpm run doc-weight:check && pnpm run docs:check && pnpm run format:check
```

## 5. Report

In the PR body, list the area's bytes and files before and after, what was deleted and why it was
safe to delete, which copy was kept for each L10 pair, and any issue you opened for a series worth
recording.
