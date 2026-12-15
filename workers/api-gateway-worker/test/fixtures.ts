/** Synthetic products for properties the one-product registry cannot show on its own. */

import {
  getProduct,
  ProductManifestSchema,
  type ProductManifest,
  type ProductManifestInput,
} from '@workers/product-manifest';

type ProductOverrides = Partial<Omit<ProductManifestInput, 'auth'>> & {
  auth?: Partial<ProductManifestInput['auth']>;
};

/**
 * A product shaped like `notes` under another id and realm, on `<id>.example.com`. It is not in
 * the registry, so `matchProduct` never resolves it: pass it to the function under test directly.
 */
export function productFixture(id: string, overrides: ProductOverrides = {}): ProductManifest {
  const notes = getProduct('notes');
  const { auth, ...rest } = overrides;
  return ProductManifestSchema.parse({
    ...notes,
    id,
    name: id,
    frontendWorker: `${id}-app-worker`,
    maintenanceFlagKey: `maintenance:${id}:enabled`,
    domains: {
      local: { port: 8899, vitePort: 5199 },
      staging: { apex: `https://${id}-staging.example.com`, extraTrustedOrigins: [] },
      production: { apex: `https://${id}.example.com`, extraTrustedOrigins: [] },
    },
    ...rest,
    auth: { ...notes.auth, realm: id, ...auth },
  });
}
