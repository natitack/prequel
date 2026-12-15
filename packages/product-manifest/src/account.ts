/**
 * The Cloudflare account's workers.dev subdomain, which every deployed apex is built from.
 * `pnpm run deploy` writes the real value here on its first run; until then nothing is deployed.
 */
export const WORKERS_DEV_SUBDOMAIN = 'your-subdomain';

/** The workers.dev origin a worker named `name` answers on. */
export const workersDevApex = (name: string): string =>
  `https://${name}.${WORKERS_DEV_SUBDOMAIN}.workers.dev`;
