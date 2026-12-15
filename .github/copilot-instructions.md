# GitHub Copilot Instructions

**The authoritative guidance for this repository is [`/AGENTS.md`](../AGENTS.md).** Read it first;
everything below is a pointer to it. A per-harness copy of the conventions drifts, and a second,
unmaintained source of truth is worse than none.

## Start here

| Question                             | Read                                                              |
| ------------------------------------ | ----------------------------------------------------------------- |
| Project-wide rules and anti-patterns | [`/AGENTS.md`](../AGENTS.md)                                      |
| What the products and workers are    | [`config/product-topology.json`](../config/product-topology.json) |
| Worker patterns and conventions      | [`workers/README.md`](../workers/README.md)                       |
| Shared code                          | [`packages/README.md`](../packages/README.md)                     |
| Security, auth, realms               | [`SECURITY.md`](../SECURITY.md)                                   |
| Everything else                      | [`docs/README.md`](../docs/README.md)                             |

## The three rules most often broken by generated code

1. **This is a pnpm workspace.** `pnpm`, never `npm` or `yarn`. Run a single workspace with
   `pnpm --filter <name> run <script>`.
2. **Check `@workers/shared` before writing a utility.** Schemas, middleware, endpoint factories and
   logging are already there.
3. **Do not hardcode a port, a worker list, a coverage threshold, or a product name.** Ports and
   topology are generated into [`config/product-topology.json`](../config/product-topology.json) and
   enforced by `pnpm run topology:check`; coverage thresholds live in each workspace's vitest
   config.

## Before opening a PR

```bash
pnpm run typecheck
pnpm test
pnpm run docs:check
```

CI is the authoritative gate: `CI Status Check` is the one required status check
`.github/rulesets/main.json` commits `main` to ([CI_CD.md](../docs/CI_CD.md#required-check)).
