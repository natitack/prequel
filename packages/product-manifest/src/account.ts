/** The account's workers.dev subdomain; `pnpm run deploy` writes the real value on first run. */
export const WORKERS_DEV_SUBDOMAIN = 'your-subdomain';

/** Optional Cloudflare resource prefix, set in spawned projects so deployments do not collide. */
export const PROJECT_PREFIX = '';

const withoutTrailingHyphens = (text: string): string => {
  let end = text.length;
  while (text[end - 1] === '-') end--;
  return text.slice(0, end);
};

const PREFIX_SLUG = /^[a-z][a-z0-9-]*$/;

export const prefixedResourceName = (name: string, prefix: string = PROJECT_PREFIX): string => {
  if (prefix === '') return name;
  const slug = withoutTrailingHyphens(prefix);
  if (!PREFIX_SLUG.test(slug)) {
    throw new Error(`project prefix "${prefix}" must be a lowercase slug (/^[a-z][a-z0-9-]*$/)`);
  }
  return `${slug}-${name}`;
};

export const workersDevApex = (name: string, prefix: string = PROJECT_PREFIX): string =>
  `https://${prefixedResourceName(name, prefix)}.${WORKERS_DEV_SUBDOMAIN}.workers.dev`;
