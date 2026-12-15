/** A SPA origin's one header policy; `_headers` repeats it verbatim, as assets answer first. */

/** Per-product `script-src` additions; `gen-spa-headers.mjs` rejects a key no worker binds. */
export const SPA_SCRIPT_SRC: Record<string, readonly string[]> = {};

/** Per product: a new one can start report-only (`false`), as an unrehearsed policy blanks it. */
export const SPA_ENFORCE_CSP: Record<string, boolean> = {
  notes: true,
};

export interface SpaSecurityHeaderOptions {
  scriptSrc?: readonly string[];
  enforce?: boolean;
  frameSrc?: readonly string[];
}

function cspDirectives(
  scriptSrc: readonly string[],
  frameSrc: readonly string[]
): Record<string, readonly string[]> {
  return {
    'default-src': ["'self'"],

    'script-src': ["'self'", ...scriptSrc],

    // `'unsafe-inline'` stays: overlays are positioned with inline `style` attributes.
    'style-src': ["'self'", "'unsafe-inline'"],

    'img-src': ["'self'", 'data:', 'blob:'],

    'font-src': ["'self'", 'data:'],

    'connect-src': ["'self'"],

    'frame-ancestors': ["'none'"],

    'base-uri': ["'none'"],
    'form-action': ["'self'"],
    'object-src': ["'none'"],

    'worker-src': ["'self'", 'blob:'],

    ...(frameSrc.length > 0 ? { 'frame-src': checkedOrigins('spaCsp: frame-src', frameSrc) } : {}),
  };
}

export function spaCsp(options: SpaSecurityHeaderOptions = {}): string {
  const directives = cspDirectives(options.scriptSrc ?? [], options.frameSrc ?? []);
  const serialized = Object.entries(directives).map(
    ([name, values]) => `${name} ${values.join(' ')}`
  );
  // Valueless, so it cannot go in the record above.
  serialized.push('upgrade-insecure-requests');
  return serialized.join('; ');
}

export function spaSecurityHeaders(options: SpaSecurityHeaderOptions = {}): Record<string, string> {
  const cspHeader = options.enforce
    ? 'Content-Security-Policy'
    : 'Content-Security-Policy-Report-Only';

  return {
    [cspHeader]: spaCsp(options),
    'Strict-Transport-Security': 'max-age=15552000; includeSubDomains',
    'X-Content-Type-Options': 'nosniff',
    // `DENY`, not the SAMEORIGIN default, so it agrees with `frame-ancestors 'none'`.
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  };
}

function checkedOrigins(what: string, origins: readonly string[]): readonly string[] {
  for (const origin of origins) {
    let parsed: URL | null = null;
    try {
      parsed = new URL(origin);
    } catch {
      // The throw below names the origin.
    }
    const ok =
      parsed !== null &&
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      parsed.origin === origin;
    if (!ok) throw new Error(`${what}: "${origin}" is not an http(s) origin`);
  }
  return origins;
}
