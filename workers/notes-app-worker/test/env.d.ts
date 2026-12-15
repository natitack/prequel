// Ambient types for this package's tests. `exports` from 'cloudflare:workers' is
// typed from `Cloudflare.GlobalProps["mainModule"]`, which each project declares:
// undeclared, `exports.default` in test/proxy.test.ts is a TS2339. The entry
// restates wrangler.toml's `main = "worker/index.ts"`.

declare namespace Cloudflare {
  interface GlobalProps {
    mainModule: typeof import('../worker/index.js');
  }
}
