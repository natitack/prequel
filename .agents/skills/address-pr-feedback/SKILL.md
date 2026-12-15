---
name: address-pr-feedback
description: >-
  Fetch review comments on the current branch's PR, address each in code, commit, push, and
  resolve the review threads.
  Trigger: "address pr feedback", "address review comments", "respond to review",
  "handle pr comments", "resolve review threads", "fix review comments", "address the feedback".
allowed-tools: Bash, Read, Write, Edit, Glob, Grep
---

# Address PR Feedback

Pull the reviewer's comments on the current branch's PR, fix each one in code, commit and push the
fixes, then resolve the review threads. Resolving threads requires the GraphQL API — the REST API
can read and reply to review comments but **cannot** mark a thread resolved — so this skill leans on
GraphQL for the reviewThreads read and the `resolveReviewThread` mutation.

---

## 1. Locate the PR

Find the open PR for the branch you are on:

```bash
gh pr view --json number,url,reviewDecision,headRefName
```

Capture the `number` for every later step. `reviewDecision` tells you whether the reviewer requested
changes (`CHANGES_REQUESTED`), approved (`APPROVED`), or only commented (`null`).

**Anti-trigger:** if there is no open PR for the current branch (`gh pr view` errors with "no pull
requests found"), stop — there is nothing to address. Open one with the `create-pr` skill first, or
confirm you are on the right branch.

---

## 2. Fetch Comments and Threads

Feedback lives in three places; gather all three so nothing is missed.

**Issue-level (conversation) comments** — top-level PR discussion, not tied to a line:

```bash
gh pr view <number> --comments
```

**Inline review comments** — the flat REST list of every line comment (handy for bodies + file/line
context; `gh api` fills in `{owner}`/`{repo}` for you):

```bash
gh api repos/{owner}/{repo}/pulls/<number>/comments
```

**Unresolved review threads (GraphQL)** — the REST list above has no resolved/unresolved state, so
use GraphQL to get thread `id`s and their `isResolved` flag. You need the thread `id` to resolve it
later (step 5).

```bash
OWNER=$(gh repo view --json owner -q .owner.login)
REPO=$(gh repo view --json name -q .name)

gh api graphql -f query='
query($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      reviewThreads(first: 100) {
        nodes {
          id
          isResolved
          isOutdated
          path
          line
          comments(first: 20) {
            nodes {
              author { login }
              body
              url
            }
          }
        }
      }
    }
  }
}' -F owner="$OWNER" -F repo="$REPO" -F number=<number>
```

Work only the threads where `isResolved` is `false`. Keep each thread's `id` next to the comment
text — you will pass it to the mutation in step 5.

---

## 3. Triage and Address

Group the unresolved comments by file and topic so related fixes land together, then work each one:

- **Actionable code change** — make the fix in the relevant file with `Edit`. Keep the change
  narrowly scoped to what the reviewer asked; don't gold-plate.
- **Question** — the reviewer is asking, not directing. Answer in a reply on that thread (below)
  rather than silently closing it.
- **Won't-fix / disagree** — reply on the thread explaining why, and leave it unresolved for the
  reviewer to decide. Do not resolve a thread you pushed back on.
- **Ambiguous** — if you cannot tell what the reviewer wants, ask the user before changing code.
  Don't guess at a fix.

Reply to a specific inline thread with the REST replies endpoint (find the root `comment_id` from the
REST list in step 2):

```bash
gh api repos/{owner}/{repo}/pulls/<number>/comments/<comment_id>/replies \
  -f body="Good catch — fixed in the pushed commit."
```

For issue-level discussion, reply with `gh pr comment <number> --body "..."`.

---

## 4. Commit and Push

Once the fixes are in the working tree, stage the specific files you changed and commit using the
`commit` skill (Conventional Commits, secret scan, correct footer), then send them up with the
`push` skill — which reruns the bounded pre-push gate and reports any failures. Do not hand-roll the
commit message or bypass the gate; let those two skills do their jobs.

---

## 5. Resolve Threads

Resolving a review thread is GraphQL-only — there is no REST equivalent, which is the crux of this
skill. For each thread you actually addressed in code, call the `resolveReviewThread` mutation with
the thread `id` you captured in step 2:

```bash
gh api graphql -f query='
mutation($threadId: ID!) {
  resolveReviewThread(input: { threadId: $threadId }) {
    thread { id isResolved }
  }
}' -F threadId="<thread_node_id>"
```

Confirm the response shows `isResolved: true`. Optionally reference the fix commit SHA in a thread
reply (step 3) before resolving, so the reviewer can see what changed.

**Only resolve threads that were actually addressed.** Leave open any thread that is a question you
answered but the reviewer must confirm, a won't-fix you pushed back on, or anything ambiguous you
raised with the user. When in doubt, leave it unresolved — the reviewer can close it themselves.

Sibling skills: [.agents/README.md](../../README.md#skills).
