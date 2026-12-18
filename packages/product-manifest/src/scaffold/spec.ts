import { PROJECT_PREFIX, WORKERS_DEV_SUBDOMAIN, prefixedResourceName } from '../account.js';
import { ROUTE_GROUPS, type SignInPolicy, type ThemeStorage } from '../schema.js';
import type { PortTriple } from './ports.js';

export const SCAFFOLD_MODES = [
  'allowlist',
  'invite-only',
] as const satisfies readonly SignInPolicy['mode'][];

export type ScaffoldMode = (typeof SCAFFOLD_MODES)[number];

export const DEFAULT_SCAFFOLD_MODE: ScaffoldMode = 'allowlist';

/** `custom-domain` takes a whole zone, a public product's shape. Private apps use a subdomain. */
export type ScaffoldHost = 'workers-dev' | 'custom-domain';

export interface ScaffoldInput {
  id: string;
  name: string;
  mode?: ScaffoldMode;
  host: ScaffoldHost;
  zone?: string;
  stagingZone?: string;
  ownerVar?: string;
  accountSubdomain?: string;
  projectPrefix?: string;
  ports: PortTriple;
}

export interface ProductSpec {
  id: string;
  name: string;
  camel: string;
  workerDir: string;
  workerName: string;
  stagingWorkerName: string;
  gatewayServiceName: string;
  stagingGatewayServiceName: string;
  mode: ScaffoldMode;
  host: ScaffoldHost;
  isWorkersDev: boolean;
  zone?: string;
  stagingZone?: string;
  ownerVar: string;
  realm: string;
  authDbBinding: string;
  ports: PortTriple;
  stagingApex: string;
  productionApex: string;
  cookieStrategy: 'shared-domain' | 'host-only';
  rpIdRule: 'base-domain' | 'full-host';
  maintenanceFlagKey: string;
  brand: {
    glyph: string;
    hue: number;
    lightness: number;
    chroma: number;
    shortName: string;
  };
  themeStorage: ThemeStorage;
  routeGroups: string[];
}

export function toCamel(id: string): string {
  return id.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}

/** The plural CSV form, so one address and many share the name. */
function defaultOwnerVar(id: string): string {
  return `${id.toUpperCase().replace(/-/g, '_')}_OWNER_EMAILS`;
}

/**
 * A placeholder brand hue, 0-359, from FNV-1a: a `charCodeAt` sum collides on anagrams.
 * Pure in the id, since `gen-product.mjs --self-check` byte-compares the emitted manifest.
 */
export function hueFromId(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    // `Math.imul` keeps the multiply in 32 bits; `*` loses precision past 2^53.
    hash = Math.imul(hash, 0x01000193);
  }
  return Math.abs(hash) % 360;
}

/**
 * A sibling root domain, not a subdomain: a free zone's Universal SSL does not cover a
 * two-level wildcard.
 */
export function deriveStagingZone(zone: string): string {
  const dot = zone.indexOf('.');
  return dot === -1 ? `${zone}-staging` : `${zone.slice(0, dot)}-staging${zone.slice(dot)}`;
}

/** The mode is checked at runtime too, because `gen-product.mjs` passes CLI strings. */
function resolveAccess(input: ScaffoldInput): { mode: ScaffoldMode; ownerVar: string } {
  const mode = input.mode ?? DEFAULT_SCAFFOLD_MODE;
  if (!(SCAFFOLD_MODES as readonly string[]).includes(mode)) {
    throw new Error(
      `scaffold: mode "${mode}" must be one of ${SCAFFOLD_MODES.join(' | ')} — no product may sign up openly`
    );
  }
  const ownerVar = input.ownerVar ?? defaultOwnerVar(input.id);
  if (!/^[A-Z][A-Z0-9_]*$/.test(ownerVar)) {
    throw new Error(`scaffold: owner env-var "${ownerVar}" must be UPPER_SNAKE_CASE`);
  }
  return { mode, ownerVar };
}

export function deriveProductSpec(input: ScaffoldInput): ProductSpec {
  const { id, name, host, ports } = input;
  const isWorkersDev = host === 'workers-dev';
  const account = input.accountSubdomain ?? WORKERS_DEV_SUBDOMAIN;

  if (!/^[a-z][a-z0-9-]*$/.test(id)) {
    throw new Error(`scaffold: id "${id}" must be a lowercase slug (/^[a-z][a-z0-9-]*$/)`);
  }
  if (!isWorkersDev && !input.zone) {
    throw new Error('scaffold: a custom-domain product needs a zone');
  }
  const { mode, ownerVar } = resolveAccess(input);

  const zone = input.zone;
  const stagingZone = isWorkersDev
    ? undefined
    : (input.stagingZone ?? deriveStagingZone(zone as string));

  const prefix = input.projectPrefix ?? PROJECT_PREFIX;
  const workerName = prefixedResourceName(`${id}-app`, prefix);
  const stagingWorkerName = prefixedResourceName(`${id}-app-staging`, prefix);
  const gatewayServiceName = prefixedResourceName('api-gateway-worker', prefix);
  const stagingGatewayServiceName = prefixedResourceName('api-gateway-worker-staging', prefix);

  return {
    id,
    name,
    camel: toCamel(id),
    workerDir: `${id}-app-worker`,
    workerName,
    stagingWorkerName,
    gatewayServiceName,
    stagingGatewayServiceName,
    mode,
    host,
    isWorkersDev,
    zone,
    stagingZone,
    ownerVar,
    // A fresh realm, so a new product is identity-isolated unless coupled by hand.
    realm: id,
    authDbBinding: `AUTH_DB_${id.toUpperCase().replace(/-/g, '_')}`,
    ports,
    stagingApex: isWorkersDev
      ? `https://${stagingWorkerName}.${account}.workers.dev`
      : `https://${stagingZone as string}`,
    productionApex: isWorkersDev
      ? `https://${workerName}.${account}.workers.dev`
      : `https://${zone as string}`,
    // workers.dev is on the Public Suffix List, so a shared-domain cookie would leak.
    cookieStrategy: isWorkersDev ? 'host-only' : 'shared-domain',
    rpIdRule: isWorkersDev ? 'full-host' : 'base-domain',
    maintenanceFlagKey: `maintenance:${id}:enabled`,
    brand: {
      // `Box` exists in every lucide version, so a scaffold always renders an icon.
      glyph: 'Box',
      hue: hueFromId(id),
      // Restated from react-ui's `oklch.ts`, which this isomorphic package cannot import.
      lightness: 59,
      chroma: 19,
      // Android ellipsizes launcher labels past 12 characters, and `BrandSchema` caps them.
      shortName: name.slice(0, 12),
    },
    themeStorage: { storageKey: `${id}:theme-mode`, persist: 'mode-only' },
    // Guarded on `ROUTE_GROUPS`: the manifest schema requires `invitations` for invite-only.
    routeGroups:
      mode === 'invite-only' && (ROUTE_GROUPS as readonly string[]).includes('invitations')
        ? ['preferences', 'invitations']
        : ['preferences'],
  };
}
