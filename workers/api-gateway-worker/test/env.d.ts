// Ambient types for THIS package's test file set, which only the wide
// tsconfig.json compiles (typecheck, lint, editor) — tsconfig.build.json includes `src/**/*`
// alone, so nothing here can reach `dist/` or change the emit contract.
//
// WHY IT EXISTS
//
// The tests drive the worker through `cloudflare:workers`, whose `env` and
// `exports` are typed as `Cloudflare.Env` / `Cloudflare.Exports`. Both are
// declared EMPTY by @cloudflare/workers-types and are meant to be merged into
// by the project — `wrangler types` is the usual generator. Without that merge
// every `env.AUTH_DB_NOTES` and every `exports.default.fetch(...)` in test/** was a
// latent error that nothing compiled, and passing `env` to a function taking
// this worker's own `Env` failed outright.
//
// Both declarations below are DERIVED, not hand-listed — apart from the two
// test-only bindings named where they are declared: `Cloudflare.Env` is
// this worker's own `src/env.ts` interface (the one every route handler is
// already typed against, and the one `check:product-wiring -- --only C2` holds
// against wrangler.toml), and `Cloudflare.Exports` is computed by workers-types
// from `mainModule`, i.e. whatever `src/index.ts` actually exports. A
// hand-written subset of bindings would rot the moment one moved.
//
// THE ALIAS ON THE NEXT LINE IS LOAD-BEARING, and its absence fails SILENTLY.
// `interface Env extends import('../src/env.js').Env {}` is TS2499 — an
// interface may only extend an identifier or qualified name — and because this
// is a `.d.ts` under `skipLibCheck: true`, tsc reports nothing at all. The
// interface just merges as EMPTY, so every `env.*` error stays exactly as it
// was and the file looks like it works. Reproduce with
// `npx tsc -p workers/api-gateway-worker/tsconfig.json --noEmit --skipLibCheck false`.
type ApiGatewayWorkerEnv = import('../src/env.js').Env;

declare namespace Cloudflare {
  // Type of `env` from 'cloudflare:workers' — this worker's bindings, plus the
  // test-only binding `vitest.config.ts` adds under `miniflare.bindings`.
  // It is a JSON string, because miniflare bindings are scalars.
  interface Env extends ApiGatewayWorkerEnv {
    WARM_UP_BUDGET: string;
  }

  // Populates `Cloudflare.Exports`, the type of `exports` from
  // 'cloudflare:workers', with the real top-level exports of the entrypoint.
  interface GlobalProps {
    mainModule: typeof import('../src/index.js');
  }
}

// `import.meta.glob` is Vite's, and test/setup.ts uses it to load every
// migration at build time. Declared here rather than by adding "vite/client" to
// the wide config's `types`, which would also pull DOM lib references and a
// pile of asset module declarations into a Workers type graph.
interface ImportMeta {
  glob<T = unknown>(
    pattern: string,
    options?: {
      query?: string;
      import?: string;
      eager?: boolean;
    }
  ): Record<string, T>;
}
