import { defineClientViteConfig } from '@workers/client-config/vite';

// Notes: dev server on 5179, proxying /api to the local worker on
// 8811 — this product's local apex in the product manifest, which the
// gateway resolves as its own Better Auth origin and route-group audience.
export default defineClientViteConfig({
  root: import.meta.dirname,
  port: 5179,
  apiProxyPort: 8811,
});
