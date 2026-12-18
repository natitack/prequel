# CI/CD

CI runs on GitHub-hosted runners. One workflow gates every pull request, one deploys `main` when you
have opted in, and Dependabot keeps the dependencies current.

## The workflows

| Workflow                                     | Runs on                                    | Does                                                                       |
| -------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------- |
| `.github/workflows/ci.yml`                   | Every pull request and push to `main`      | The oracles, lint, typecheck, tests with coverage, E2E, the bundle size    |
| `.github/workflows/deploy.yml`               | CI passing on `main`, once `deploy:ci` ran | `pnpm run deploy` against your account ([below](#deploy-on-push))          |
| Dependabot                                   | Weekly (`.github/dependabot.yml`)          | Update pull requests, which CI gates like any other ([below](#dependabot)) |
| `.github/workflows/dependabot-automerge.yml` | Dependabot's pull requests                 | Turns on auto-merge for a minor or patch update                            |
| `.github/workflows/nightly.yml`              | Daily                                      | The soft gates, into one issue labelled `nightly`                          |
| `.github/workflows/main-red.yml`             | CI or Deploy finishing on `main`           | Keeps one issue open per workflow that is red on `main`                    |
| `.github/workflows/actions-cache-gc.yml`     | Daily                                      | Prunes superseded Actions cache entries                                    |
| `.github/workflows/devcontainer-image.yml`   | Its files changing on `main`, weekly       | Publishes the dev container image, in this repository only                 |

## What `ci.yml` checks

The same commands you run locally, so a red job reproduces with the command it names:

- **Oracles:** every script in `.github/ci-oracles.json` (`pnpm run oracles:run` runs the same
  list, past a failure), knip and `format:check` among them; then
  `bash scripts/oracles/validate-migrations.sh` and every `scripts/__tests__/*.test.sh`, the suites
  that prove the oracles themselves.
- **Lint and typecheck:** `pnpm run lint` over the whole tree, `pnpm run typecheck`.
- **Tests:** `pnpm run test:coverage` and `pnpm run test:react:coverage`, split into the four
  entries of one matrix (packages, workers, react, tooling) on vitest config boundaries. Each
  workspace's coverage floor is in its vitest config, so a drop fails the job.
  `ci-test-split:check` proves every suite is claimed by exactly one entry.
- **Secret scan:** gitleaks over the pull request's commits, with `.gitleaks.toml`.
- **SPA E2E:** `pnpm run test:e2e:apps`, every worker's route-mocked Playwright suite.
  A failure uploads the HTML reports.
- **Full-stack E2E:** `test:e2e:stack`, unmocked, on `pnpm run dev`.
- **Build:** `pnpm run build` and `bash scripts/oracles/check-bundle-size.sh`, which fails a worker
  bundle over Cloudflare's size limit.

What runs locally first, and why the rest is CI-only: [pre-push-gate.md](./pre-push-gate.md). What
each oracle catches: [oracles.md](./oracles.md).

## Required check

`ci.yml`'s final job is named `CI Status Check`. It depends on every other job and fails unless
each of them succeeded, so it is the one status a merge needs.
[`.github/rulesets/main.json`](../.github/rulesets/main.json) commits `main` to it: a pull request
is required, history is linear (squash or rebase), force pushes and deletion are refused, and
`CI Status Check` must pass. `gate-name:check` fails a rename of that job, which would otherwise
leave the ruleset waiting for a check that never reports.

Apply the ruleset to your repository once:

```bash
pnpm run repo:protect
```

It creates or updates the ruleset from the committed file. Rulesets on a private repository need a
paid GitHub plan; on a public one they are free. `ci.yml` never gains an `on: paths:` filter, since
a workflow that does not run reports no check, and the merge would wait forever.

## Deploy on push

`pnpm run deploy:ci` stores `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as repository
secrets ([deployment-guide.md](./deployment-guide.md#deploy-on-push-pnpm-run-deployci)). With both
set, `deploy.yml` runs `pnpm run deploy` on the commit each time CI passes on a push to `main`;
with either absent its deploy job is skipped, so a fork that never deploys stays green. Deploys
queue rather than overlap, run in the `production` environment (add protection rules there to
require an approval), and can be started by hand from `main` with **Run workflow**. The deploy in
CI never prompts and never prints a bootstrap link, so the first deploy is a terminal one.

## Dependabot

`.github/dependabot.yml` covers four ecosystems: npm (the pnpm workspace), GitHub Actions, the dev
container's features, and Docker base images.

- **Cooldown:** an update is proposed only once its release is 7 days old, the same rule
  `minimumReleaseAge` applies to every install ([versions.md](./versions.md)).
- **Grouped:** minor and patch updates arrive as one pull request per ecosystem; a major update
  arrives alone, since it usually needs code changes (the
  [major-update skill](../.agents/skills/major-update/SKILL.md)). `better-auth` and
  `@better-auth/*` form a group of their own, so their exact pins move together
  ([versions.md](./versions.md#better-auth)).
- **Auto-merge:** `dependabot-automerge.yml` enables auto-merge on Dependabot's minor and patch
  pull requests, and GitHub squash-merges each once `CI Status Check` passes. Majors and the
  better-auth group wait for a person. It needs two settings: **Allow auto-merge** under the
  repository's Settings → General, and the ruleset applied (`pnpm run repo:protect`); until then
  every update waits for a person.

A Dependabot pull request that fails CI stays open; fix it on its branch or close it. The
[update skill](../.agents/skills/update/SKILL.md) covers what Dependabot leaves behind.

## Reading a failure

1. Open the failed job; the step's command is the one to run locally.
2. An oracle failure prints its rule id and the fix. Its section in [oracles.md](./oracles.md)
   says why the rule exists.
3. A test that passes locally but fails in CI is usually order or timing: see
   [testing-conventions.md](./testing-conventions.md).
