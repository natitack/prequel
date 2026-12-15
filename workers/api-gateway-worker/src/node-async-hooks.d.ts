/**
 * workerd serves `node:async_hooks` under `nodejs_compat`, and
 * `@cloudflare/workers-types` declares no `node:` module. This declares what
 * `better-auth-storage.ts` constructs and no more: `@types/node` in the build's
 * `types` would put every Node global in a Worker's type graph.
 */
declare module 'node:async_hooks' {
  export class AsyncLocalStorage<T = unknown> {
    getStore(): T | undefined;
    run<R>(store: T, callback: () => R): R;
  }
}
