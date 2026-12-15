# Packages

The shared libraries the workers and the SPA build on. This page covers what applies across all of
them; each package's own `README.md` covers itself, including the invariants that matter when
changing it.

TDD and DRY apply here as everywhere ([AGENTS.md](../AGENTS.md)), and more so: shared code reaches
every worker, so a change here ships with its tests and a `README.md` update in the same PR.

## Overview

| Package                                          | Runtime | Purpose                                                                     |
| ------------------------------------------------ | ------- | --------------------------------------------------------------------------- |
| [@workers/shared](./shared/)                     | Workers | Schemas, middleware, gateway-token auth, factories, flags, logging          |
| [@workers/product-manifest](./product-manifest/) | Both    | The product registry: realms, route groups, ports, flags; the scaffolder    |
| [@workers/spa-host](./spa-host/)                 | Workers | The server half of a SPA: hosting, `/api` proxy, trust headers, CSP         |
| [@workers/react-ui](./react-ui/)                 | Browser | Design system: components, the OKLCH theme engine, tokens                   |
| [@workers/client-runtime](./client-runtime/)     | Browser | The browser runtime: Better Auth client, sign-in and passkey UI, fetch, SSE |
| [@workers/client-config](./client-config/)       | Build   | Shared Vite and Vitest config factories for the SPAs                        |
| [@workers/spa-e2e](./spa-e2e/)                   | Test    | Route-mocked Playwright and Gherkin kit shared by the SPAs                  |
| [@workers/ui-inspector](./ui-inspector/)         | Build   | Dev-only Vite plugin: alt-click an element to copy its source location      |

**Browser-only packages never enter Workers runtime code:** `react-ui`, `client-runtime` and
`client-config`.

**`@workers/react-ui` is source-first, with no build.** Its `exports` point at TypeScript source, and
each consumer (the SPA, the design lab, `client-runtime`) compiles it. Tailwind v4 consumers import
`@workers/react-ui/styles/app.css`, which carries its own `@source`. The design-system guides are in
[react-ui/docs/](./react-ui/docs/README.md).

## Task Navigation

| Task                | Read                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------- |
| Add shared utility  | [shared/README.md](./shared/README.md#invariants-and-gotchas)                               |
| Add Zod schema      | [shared/README.md](./shared/README.md#invariants-and-gotchas) + [Zod docs](https://zod.dev) |
| Add a product       | [adding-a-product.md](../docs/adding-a-product.md)                                          |
| Add authentication  | [SECURITY.md](../SECURITY.md)                                                               |
| Work on a component | [react-ui/docs/](./react-ui/docs/README.md) + [the design lab](../lab/ui/README.md)         |

## DRY Enforcement

| Occurrences | Action                           |
| ----------- | -------------------------------- |
| 1           | Keep inline in worker            |
| 2           | Note it, consider extracting     |
| 3+          | **Extract to `@workers/shared`** |

**Belongs in `@workers/shared`:** Zod schemas for any request or response that crosses a worker
boundary (notes' live in the `@workers/shared/notes` entry), shared types, middleware (gateway token,
sessions, rate limiting, tracing), endpoint factories such as `createHealthEndpointHandler`, and
error and response helpers.

**Stays in a worker:** its business logic, its queries, one-off helpers and its configuration.

## Anti-patterns

### Never Do

- **Never import from workers into packages** — dependencies point one way
- **Never add worker-specific logic to shared** — keep it generic
- **Never skip tests for shared utilities** — they affect every worker
- **Never forget to export from `src/index.ts`** — an unexported utility is unreachable

### Always Do

- **Search `packages/shared/src/` first** — before creating any utility
- **Export from `src/index.ts`** with an explicit `export { … } from` line
- **Document the export** in the package's `README.md`

## Adding code to `@workers/shared`

1. Put it in the directory for its concern: `src/schemas/`, `src/types/`, `src/utils/`,
   `src/middleware/`, `src/factories/`, `src/flags/` or `src/integrations/`.
2. Export it from `src/index.ts`. **Keep the barrel an explicit list**: `docs:check` reads it to
   prove that every symbol a doc imports exists, which an `export *` would make unknowable.
3. Write its tests, in a `__tests__/` beside it or under `test/`.
4. Add it to [shared/README.md](./shared/README.md).

## Package Structure

Every package has a `README.md`, a `package.json`, `src/` and one or two TypeScript configs:

- `tsconfig.json`: the lint, editor and typecheck file set (source, tests, config files). ESLint's
  shared `projectService` resolves through it.
- `tsconfig.build.json`: only in the packages that emit (`shared`, `product-manifest`, `spa-host`),
  the `src`-only emit contract that `build` names with `-p`.

Why the emitting packages have two: [eslint-configuration.md](../docs/eslint-configuration.md).
Lint runs from the root only, `pnpm run lint`.

## See also

- [shared/README.md](./shared/README.md) — the `@workers/shared` API
- [SECURITY.md](../SECURITY.md) — the authentication model
