/**
 * @workers/product-manifest — the declarative source of truth for every
 * product. See {@link ./schema.ProductManifestSchema} for the shape and
 * {@link ./registry.matchProduct} for the single per-request seam.
 */

export * from './schema.js';
export * from './registry.js';
export * from './derive.js';
export * from './secrets.js';
export * from './ops.js';
export * from './local.js';
export * from './local-host.js';
export * from './surfaces.js';
export * from './account.js';
