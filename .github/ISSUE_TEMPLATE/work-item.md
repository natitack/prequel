---
name: Work item
about: A defect, a deferral, or anything approved that will not land in the PR in front of you.
title: '<workspace>: <what is wrong>'
---

<!--
The title prefix names the workspace the fix lands in (`react-ui:`, `notes-worker:`, `scripts:`),
matching the commit convention. Add one kind label after filing: bug, enhancement, tech-debt or
question. Keep all five `##` headings, in this order.
-->

## Problem

What is wrong, in a sentence or two, and what it costs. Not what to do about it.

## Evidence

Command output, `file.ts:42` references. Put a date on every measured number.

## Verify

```bash
# fixed when 0
<a command that prints the number that is wrong today>
```

## Acceptance criteria

- [ ] Something a change to the tree makes true, and a test can check.

## Notes

The paths this will touch, links, a closed duplicate, what you deliberately left out.
