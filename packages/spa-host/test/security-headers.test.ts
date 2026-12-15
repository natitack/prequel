/**
 * The SPA security-header policy. `createSpaHost` and `gen-spa-headers.mjs` both read one record,
 * so pinning it here pins both halves.
 */

import { describe, it, expect } from 'vitest';
import { spaCsp, spaSecurityHeaders, SPA_SCRIPT_SRC } from '../src/security-headers.js';

/** Parse a policy string into `{ directive: [sources] }`. */
function parse(policy: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const part of policy.split(';')) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name) out[name] = values;
  }
  return out;
}

describe('spaCsp', () => {
  it('denies everything by default', () => {
    expect(parse(spaCsp())['default-src']).toEqual(["'self'"]);
  });

  it('allows no inline or eval script', () => {
    // An inline <script> would need 'unsafe-inline'; gen-spa-headers.mjs rejects one.
    const scriptSrc = parse(spaCsp())['script-src'];
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).not.toContain("'unsafe-eval'");
    expect(scriptSrc).toEqual(["'self'"]);
  });

  it('appends caller-supplied script origins', () => {
    const scriptSrc = parse(spaCsp({ scriptSrc: ['https://static.cloudflareinsights.com'] }))[
      'script-src'
    ];
    expect(scriptSrc).toEqual(["'self'", 'https://static.cloudflareinsights.com']);
  });

  it("keeps 'unsafe-inline' in style-src", () => {
    // Base UI and floating-ui place overlays with inline `style` attributes, which CSP folds into
    // style-src; removing this blanks every overlay silently.
    expect(parse(spaCsp())['style-src']).toContain("'unsafe-inline'");
  });

  it('states the directives that do NOT inherit from default-src', () => {
    // These four do not inherit from `default-src`, so omitting one is a silent hole.
    const d = parse(spaCsp());
    expect(d['frame-ancestors']).toEqual(["'none'"]);
    expect(d['base-uri']).toEqual(["'none'"]);
    expect(d['form-action']).toEqual(["'self'"]);
    expect(d['object-src']).toEqual(["'none'"]);
  });

  it('includes the valueless upgrade-insecure-requests directive', () => {
    expect(spaCsp()).toMatch(/(^|;\s*)upgrade-insecure-requests\s*$/);
  });

  it('allows the data:/blob: URIs the built bundles actually emit', () => {
    const d = parse(spaCsp());
    expect(d['img-src']).toEqual(["'self'", 'data:', 'blob:']);
    expect(d['font-src']).toEqual(["'self'", 'data:']);
    expect(d['worker-src']).toEqual(["'self'", 'blob:']);
  });

  it('keeps connect-src same-origin (every API call goes through /api/*)', () => {
    expect(parse(spaCsp())['connect-src']).toEqual(["'self'"]);
  });

  it('states no frame-src for a SPA that frames nothing, so default-src governs framing', () => {
    expect(parse(spaCsp())).not.toHaveProperty('frame-src');
    expect(parse(spaCsp({ frameSrc: [] }))).not.toHaveProperty('frame-src');
  });

  it('lets a SPA frame exactly the origins it is given, and keeps it unframeable itself', () => {
    const frames = [
      'http://views.localhost:1900',
      'https://views-staging.example.workers.dev',
      'https://views.example-staging.com',
    ];
    const d = parse(spaCsp({ frameSrc: frames }));
    expect(d['frame-src']).toEqual(frames);
    expect(d['frame-ancestors']).toEqual(["'none'"]);
    expect(spaCsp({ frameSrc: frames })).toMatch(/upgrade-insecure-requests$/);
  });

  it('refuses a frame source that is not a bare http(s) origin', () => {
    for (const bad of [
      '*',
      "'self'",
      'https://x.dev/v1/frame',
      'javascript:alert(1)',
      'x; script-src *',
    ]) {
      expect(() => spaCsp({ frameSrc: [bad] }), bad).toThrow(
        /frame-src: .* is not an http\(s\) origin/
      );
    }
  });
});

describe('SPA_SCRIPT_SRC — the per-product additions both emitters read', () => {
  it('widens script-src by exactly what an entry declares', () => {
    // Both halves must allow the same per-product origins, or deep links lose the beacon.
    const workerHalf = spaSecurityHeaders({ scriptSrc: ['https://static.cloudflareinsights.com'] });
    const policy = workerHalf['Content-Security-Policy-Report-Only'];
    expect(policy).toContain("script-src 'self' https://static.cloudflareinsights.com");
  });

  it('declares no addition today: no SPA binds WEB_ANALYTICS_TOKEN', () => {
    expect(SPA_SCRIPT_SRC).toEqual({});
  });

  it('gives a product with no entry the bare policy', () => {
    const headers = spaSecurityHeaders({ scriptSrc: SPA_SCRIPT_SRC['notes'] });
    expect(headers['Content-Security-Policy-Report-Only']).toContain("script-src 'self';");
  });
});

describe('spaSecurityHeaders', () => {
  it('reports rather than enforces by default', () => {
    const headers = spaSecurityHeaders();
    expect(headers).toHaveProperty('Content-Security-Policy-Report-Only');
    expect(headers).not.toHaveProperty('Content-Security-Policy');
  });

  it('enforces when asked', () => {
    const headers = spaSecurityHeaders({ enforce: true });
    expect(headers).toHaveProperty('Content-Security-Policy');
    expect(headers).not.toHaveProperty('Content-Security-Policy-Report-Only');
  });

  it('emits the same policy either way', () => {
    expect(spaSecurityHeaders({ enforce: true })['Content-Security-Policy']).toBe(
      spaSecurityHeaders()['Content-Security-Policy-Report-Only']
    );
  });

  it('sets X-Frame-Options: DENY, agreeing with frame-ancestors', () => {
    // Older browsers honour only `X-Frame-Options`, so it must agree with `frame-ancestors`.
    const headers = spaSecurityHeaders();
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Content-Security-Policy-Report-Only']).toContain("frame-ancestors 'none'");
  });

  it('sets the transport and isolation headers', () => {
    const headers = spaSecurityHeaders();
    expect(headers['Strict-Transport-Security']).toBe('max-age=15552000; includeSubDomains');
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['Cross-Origin-Opener-Policy']).toBe('same-origin');
    expect(headers['Cross-Origin-Resource-Policy']).toBe('same-origin');
    expect(headers['Permissions-Policy']).toBe(
      'camera=(), microphone=(), geolocation=(), payment=()'
    );
  });

  it('returns only string values (the _headers writer cannot serialize anything else)', () => {
    for (const value of Object.values(spaSecurityHeaders())) {
      expect(typeof value).toBe('string');
      expect(value).not.toContain('\n');
    }
  });
});
