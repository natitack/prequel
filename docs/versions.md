# Versions and the update policy

Every tool is pinned in exactly one place, and every update arrives as a pull request that CI gates.
This page names each pin, why it is pinned the way it is, and how it moves.

## Toolchain pins

| Tool                   | Pinned in                                                                                        | Moves by                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| Node                   | `.nvmrc` (the major CI and the container install), `engines` in every `package.json` (the floor) | A person, with `@types/node` ([below](#syncpack-groups))         |
| pnpm                   | `packageManager` in the root `package.json`; corepack installs it                                | A person: `corepack use pnpm@<version>`                          |
| TypeScript             | `@typescript/native` (`tsc` 7) and `typescript` as `@typescript/typescript6` in every workspace  | Dependabot, grouped                                              |
| Claude Code            | `CLAUDE_CODE_VERSION` in `.devcontainer/Dockerfile` (`stable` by default); it updates itself     | Edit the build arg to hold a version                             |
| OpenCode               | `OPENCODE_VERSION` in `.devcontainer/opencode-pin.sh`                                            | A person, after reading upstream's plugin and permission changes |
| gitleaks               | `GITLEAKS_VERSION` and `GITLEAKS_SHA256` in `.devcontainer/Dockerfile`                           | A person, version and checksum together                          |
| Dev container features | `.devcontainer/devcontainer-lock.json` (by digest)                                               | Dependabot (devcontainers)                                       |
| GitHub Actions         | Each `uses:` in `.github/workflows` and `.github/actions`                                        | Dependabot (github-actions)                                      |

**Why two TypeScripts.** `tsc` is TypeScript 7, the native compiler: it typechecks and builds. The
`typescript` package name resolves to the 6.0 JavaScript API, because type-aware ESLint
(`typescript-eslint`) still loads the compiler as a library. Both move together; drop the alias
once `typescript-eslint` supports 7
([eslint-configuration.md](./eslint-configuration.md)).

**Why OpenCode is pinned and Claude Code is not.** `.opencode/` and `opencode.json` are written
against one OpenCode version's plugin and permission API, so a silent upgrade could disarm the
[agent guard](./agent-safety.md). Claude Code comes from the official installer and updates itself
inside the container, so the image follows its `stable` channel; set the build arg to a version to
hold one.

## Syncpack groups

`.syncpackrc.json` holds every workspace to one policy, and `pnpm run syncpack:check` fails a
`package.json` that drifts from it. `pnpm exec syncpack fix` repairs one. Each group carries its
reason as its label:

| Group                         | Rule                                                                                                                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local packages                | `workspace:*`, always                                                                                                                                                              |
| `@types/node`                 | Pinned to the `.nvmrc` major: newer types would let the compiler accept APIs the runtime lacks                                                                                     |
| Workers runtime and React     | `wrangler`, `@cloudflare/workers-types`, `@cloudflare/vitest-plugin`, `vitest`, `hono`, `react`, `react-dom`, their types, `lucide-react`, `typescript`: the same range everywhere |
| `better-auth` and its plugins | An exact version, no range ([below](#better-auth))                                                                                                                                 |
| `vitest`                      | A tilde range, since `@cloudflare/vitest-plugin` supports specific minors                                                                                                          |
| Everything else               | A caret range                                                                                                                                                                      |

### better-auth

`better-auth`, `@better-auth/passkey` and `@better-auth/core` are pinned exactly. An upstream bug
makes Better Auth's async storage hang on Cloudflare Workers, and api-gateway-worker works around it
in `src/better-auth-storage.ts`; a caret would let a patch release change the internals that
workaround depends on. Bump it on purpose: read the release notes against that file, run the
gateway's suite, and sign in end to end. Unpin once upstream fixes the bug.

Dependabot proposes the three as one group, `better-auth`, so a bump never splits the pin between
workspaces, and that pull request is never auto-merged: it waits for the reading above.

## Supply-chain delay

`pnpm-workspace.yaml` sets `minimumReleaseAge: 10080`: pnpm refuses to install a release younger
than 7 days, since a compromised publish is usually caught and pulled within that time. Dependabot's
cooldown applies the same rule to the pull requests it opens, so an update never waits on the
install refusing it. `allowBuilds` in the same file lists the only dependencies whose install
scripts run; `install-scripts:check` fails a new one until it is listed.

## How updates arrive

- **Dependabot** opens grouped minor and patch pull requests and auto-merges them once
  `CI Status Check` passes; majors arrive alone and wait for a person
  ([CI_CD.md](./CI_CD.md#dependabot)).
- **The [update skill](../.agents/skills/update/SKILL.md)** is the maintenance pass for what
  Dependabot leaves: a stuck or failing update pull request, syncpack drift, the pins above, dead
  code and docs.
- **The [major-update skill](../.agents/skills/major-update/SKILL.md)** migrates one major version,
  with the breaking changes researched first.

When you move a pin by hand, change it in its one place above, update this page if the reason
changed, and let CI prove the rest.
