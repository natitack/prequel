/**
 * A preview stack's public base: `--<stack>.<zone>`, served at `https://<product><base>`.
 * The rule is `parsePublicBase`; `@workers/product-manifest` keeps a copy one table tests.
 */

export const PUBLIC_BASE_VAR = 'STACK_PUBLIC_BASE';

const SLUG = '[a-z0-9]+(?:-[a-z0-9]+)*';
const PUBLIC_BASE = new RegExp(`^--${SLUG}(?:\\.${SLUG}){2,}$`);

/**
 * Anything else throws: every origin auth trusts is built from it.
 */
export function parsePublicBase(raw) {
  if (raw === undefined || raw === '') return null;
  if (typeof raw !== 'string' || !PUBLIC_BASE.test(raw) || raw.endsWith('.localhost')) {
    throw new RangeError(
      `${PUBLIC_BASE_VAR} must look like --<stack>.<zone> (--pr-12.example.dev), got ${JSON.stringify(raw)}`
    );
  }
  return raw;
}

export const previewBase = (stack, zone) => parsePublicBase(`--${stack}.${zone}`);

export const publicHostname = (label, base) => `${label}${base}`;
