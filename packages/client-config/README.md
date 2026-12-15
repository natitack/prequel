# @workers/client-config

Shared build config for the SPA workers. It is plain `.js`, with no build step and no `dist`: a
client's `vite.config.ts` imports it, and Vite's config loader externalizes `node_modules` deps, so
Node (and knip's config loader) must be able to load it directly. A raw `.ts` fails there with
`ERR_UNKNOWN_FILE_EXTENSION` on runtimes without TypeScript type-stripping, and a built `dist`
breaks knip's static analysis, since that CI job builds nothing. JSDoc gives callers the types.

## Usage

```ts
// workers/<client>/vite.config.ts
import { defineClientViteConfig } from '@workers/client-config/vite';

export default defineClientViteConfig({
  root: import.meta.dirname,
  port: 5179, // omit for Vite's default (5173)
  apiProxyPort: 8811, // the local worker port the dev server proxies /api to
});
```

`defineClientViteConfig` builds the standard client Vite config — React +
Tailwind v4 plugins, `@`→`src` alias, dev-server `/api` proxy, and hashed asset
chunk naming with a build manifest. Pass `extend` for a per-client escape hatch
(merged last via Vite's `mergeConfig`).

`devHeadersFromGeneratedFile(root)` and `devPortOffset()` are exported too, for any other
dev-server factory that must serve the same headers and shift by the same dev slot.

Ports are allocated by the scaffolder (`pnpm run gen:product`), not chosen by
hand — see `scripts/lib/ports.mjs` and `config/product-topology.json`.

## `./vitest`

The second export is the matching factory for a SPA's React test suite: happy-dom, the `@` alias,
the test pool choice and the coverage setup, with only the thresholds left to each app.

```ts
// workers/<client>/vitest.config.react.ts
import { defineReactVitestConfig } from '@workers/client-config/vitest';

export default defineReactVitestConfig({
  root: __dirname,
  thresholds: { statements: 80, branches: 70, functions: 80, lines: 80 },
});
```

## Invariants and gotchas

- **The dev-server watcher polls, and must.** A devcontainer on a 9p drvfs mount of a Windows host
  delivers no inotify events, so without `server.watch.usePolling` Vite transforms a module on its
  first request and serves that copy forever. The failure is silent: Tailwind v4 does its own
  `@source` scanning, so `hmr update /src/index.css` keeps arriving and the loop looks alive while
  every JS edit is invisible. Override it via `extend` on a host with a working inotify if the
  `stat()` traffic matters.
