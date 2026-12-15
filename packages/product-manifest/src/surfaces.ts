/**
 * `publicSurfaces()`: every product as the deployable surface shared tooling reads (icons, SPA
 * headers, the public-apps list, owned zones). Auth never reads this.
 */

import { ENV_NAMES, type Brand, type EnvName, type ProductManifest } from './schema.js';
import { PRODUCTS } from './registry.js';

export const APP_HEALTH_PATH = '/api/health?includeExternal=true';

const apexByEnv = (domains: Record<EnvName, { apex: string }>) =>
  Object.fromEntries(ENV_NAMES.map((env) => [env, domains[env].apex])) as Record<EnvName, string>;

/** Asserts no two products share an id, a worker or a host. Exported for tests. */
export function assertDistinctSurfaces(products: readonly ProductManifest[]): void {
  const ids = new Set<string>();
  for (const { id } of products) {
    if (ids.has(id)) {
      throw new Error(`product-manifest: two products share the id "${id}"; ids are unique`);
    }
    ids.add(id);
  }
  const claims = new Map<string, string>();
  const claim = (value: string, owner: string, what: string) => {
    const other = claims.get(`${what}:${value}`);
    if (other !== undefined) {
      throw new Error(
        `product-manifest: "${other}" and "${owner}" share the ${what} "${value}"; ` +
          'every product owns its worker and its hosts alone'
      );
    }
    claims.set(`${what}:${value}`, owner);
  };
  for (const { id, frontendWorker, domains } of products) {
    claim(frontendWorker, id, 'worker');
    for (const env of ENV_NAMES) {
      claim(new URL(domains[env].apex).host.toLowerCase(), id, `${env} host`);
    }
  }
}

assertDistinctSurfaces(PRODUCTS);

export interface PublicSurface {
  id: string;
  name: string;
  worker: string;
  brand: Brand;
  apex: Record<EnvName, string>;
  zoneName: string | null;
  healthPath: string;
  /** The `CONTROL_KV` maintenance key. */
  maintenanceKey: string;
}

/** Every product, in registry order. Worker names are joined in `config/product-topology.json`. */
export function publicSurfaces(): PublicSurface[] {
  return PRODUCTS.map((product) => ({
    id: product.id,
    name: product.name,
    worker: product.frontendWorker,
    brand: product.brand,
    apex: apexByEnv(product.domains),
    zoneName: product.domains.production.zoneName ?? null,
    healthPath: APP_HEALTH_PATH,
    maintenanceKey: product.maintenanceFlagKey,
  }));
}

const workersDevZone = (host: string): string =>
  host.endsWith('.workers.dev') ? host.split('.').slice(-3).join('.') : host;

/**
 * Every zone a surface is served from when deployed, the account's workers.dev subdomain included:
 * a fetch of an address someone typed refuses these, as it would arrive as this service.
 */
export function ownedZones(surfaces: readonly PublicSurface[] = publicSurfaces()): string[] {
  const zones = new Set<string>();
  for (const surface of surfaces) {
    for (const env of ENV_NAMES) {
      if (env === 'local') continue;
      zones.add(workersDevZone(new URL(surface.apex[env]).hostname));
    }
    if (surface.zoneName !== null) zones.add(surface.zoneName);
  }
  return [...zones].sort();
}
