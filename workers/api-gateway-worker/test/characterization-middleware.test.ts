/**
 * Middleware Characterization Tests (consolidated)
 *
 * Merges middleware behavior characterization tests into a single file
 * to reduce Cloudflare Workers runtime startup overhead (~4-5s per file).
 *
 * Merged from: characterization-cors.test.ts, characterization-debug-auth.test.ts,
 * characterization-rate-limiter.test.ts
 */

import { describe, it, expect } from 'vitest';
import { fetchAs } from './helpers.js';

/** The notes SPA's proxy: it declares `/preferences`, an authenticated route. */
const notesFetch = fetchAs('notes');

describe('CORS configuration', () => {
  /**
   * Helper to send a CORS preflight request.
   * Browsers send these before cross-origin requests with custom headers.
   */
  async function sendPreflight(
    requestHeaders: string,
    origin = 'http://localhost:3000'
  ): Promise<Response> {
    return notesFetch('http://localhost/health', {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': requestHeaders,
      },
    });
  }

  describe('Allowed headers', () => {
    it('allows Content-Type in preflight', { timeout: 30_000 }, async () => {
      const res = await sendPreflight('Content-Type');

      const allowHeaders = res.headers.get('Access-Control-Allow-Headers');
      expect(allowHeaders).toBeTruthy();
      expect(allowHeaders!.toLowerCase()).toContain('content-type');
    });

    it('allows Authorization in preflight', async () => {
      const res = await sendPreflight('Authorization');

      const allowHeaders = res.headers.get('Access-Control-Allow-Headers');
      expect(allowHeaders).toBeTruthy();
      expect(allowHeaders!.toLowerCase()).toContain('authorization');
    });

    it('does NOT include X-User-Context in allowed headers (internal only)', async () => {
      const res = await sendPreflight('Content-Type');

      const allowHeaders = res.headers.get('Access-Control-Allow-Headers');
      expect(allowHeaders).toBeTruthy();
      expect(allowHeaders!.toLowerCase()).not.toContain('x-user-context');
    });

    it('allows X-Requested-With in preflight (CSRF protection)', async () => {
      const res = await sendPreflight('X-Requested-With');

      const allowHeaders = res.headers.get('Access-Control-Allow-Headers');
      expect(allowHeaders).toBeTruthy();
      expect(allowHeaders!.toLowerCase()).toContain('x-requested-with');
    });
  });

  describe('Credentials', () => {
    it('sets Access-Control-Allow-Credentials to true (cookie-based auth)', async () => {
      const res = await sendPreflight('Content-Type');

      const credentials = res.headers.get('Access-Control-Allow-Credentials');
      expect(credentials).toBe('true');
    });
  });

  describe('Origin handling', () => {
    // Both pass because vitest binds `ENVIRONMENT: 'local'`. `resolveCorsOrigin` reflects a
    // loopback origin only in `local`, and only for an exact hostname. A substring check once
    // reflected `https://localhost.attacker.example` with credentials. See cors-origin.test.ts.
    it('reflects localhost origin in Access-Control-Allow-Origin', async () => {
      const res = await sendPreflight('Content-Type', 'http://localhost:3000');

      const allowOrigin = res.headers.get('Access-Control-Allow-Origin');
      expect(allowOrigin).toBe('http://localhost:3000');
    });

    it('reflects 127.0.0.1 origin', async () => {
      const res = await sendPreflight('Content-Type', 'http://127.0.0.1:8791');

      const allowOrigin = res.headers.get('Access-Control-Allow-Origin');
      expect(allowOrigin).toBe('http://127.0.0.1:8791');
    });

    it('returns null origin for unknown non-localhost origins without ALLOWED_ORIGINS', async () => {
      const res = await sendPreflight('Content-Type', 'https://evil.com');

      const allowOrigin = res.headers.get('Access-Control-Allow-Origin');
      expect(allowOrigin).toBeFalsy();
    });
  });

  describe('Methods', () => {
    it('allows GET, POST, PUT, PATCH, DELETE, OPTIONS methods', async () => {
      const res = await sendPreflight('Content-Type');

      const allowMethods = res.headers.get('Access-Control-Allow-Methods');
      expect(allowMethods).toBeTruthy();
      expect(allowMethods).toContain('GET');
      expect(allowMethods).toContain('POST');
      expect(allowMethods).toContain('PUT');
      expect(allowMethods).toContain('PATCH');
      expect(allowMethods).toContain('DELETE');
      expect(allowMethods).toContain('OPTIONS');
    });
  });

  describe('Max-Age', () => {
    it('sets Access-Control-Max-Age to 600', async () => {
      const res = await sendPreflight('Content-Type');

      const maxAge = res.headers.get('Access-Control-Max-Age');
      expect(maxAge).toBe('600');
    });
  });
});

describe('Characterization: Debug auth integration in API gateway', () => {
  it('debug mode bypasses the session check on an authenticated route', async () => {
    const noAuthRes = await notesFetch('http://localhost/preferences');
    expect(noAuthRes.status).toBe(401);

    const debugRes = await notesFetch('http://localhost/preferences', {
      headers: {
        'X-Debug-Token': 'test-debug-token',
      },
    });

    expect(debugRes.status).not.toBe(401);
  });

  it('debug token is checked via X-Debug-Token header', async () => {
    const res = await notesFetch('http://localhost/preferences', {
      headers: {
        'X-Debug-Token': 'test-debug-token',
      },
    });

    expect(res.status).not.toBe(401);
  });

  it('debug user context reaches an authenticated route', async () => {
    const res = await notesFetch('http://localhost/preferences', {
      headers: {
        'X-Debug-Token': 'test-debug-token',
      },
    });

    expect(res.status).not.toBe(401);
  });

  it('invalid debug token does not bypass auth', async () => {
    const res = await notesFetch('http://localhost/preferences', {
      headers: {
        'X-Debug-Token': 'wrong-token',
      },
    });

    expect(res.status).toBe(401);
  });

  it('missing debug token does not bypass auth', async () => {
    const res = await notesFetch('http://localhost/preferences');

    expect(res.status).toBe(401);
  });
});

describe('Rate limiter', () => {
  describe('exemptions', () => {
    it('GET requests to /auth/* skip rate limiting', async () => {
      const responses = [];
      for (let i = 0; i < 25; i++) {
        const res = await notesFetch('http://localhost/auth/me', {
          method: 'GET',
          headers: { 'X-Requested-With': 'vitest' },
        });
        responses.push(res.status);
      }

      expect(responses.every((s) => s !== 429)).toBe(true);
    });
  });

  describe('enforcement', () => {
    it('POST requests to /auth/* are rate limited', async () => {
      const body = JSON.stringify({ email: 'rate-test@example.com', password: 'test' });

      const statuses: number[] = [];
      for (let i = 0; i < 25; i++) {
        const res = await notesFetch('http://localhost/auth/sign-up/email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'vitest',
          },
          body,
        });
        statuses.push(res.status);
      }

      const has429 = statuses.some((s) => s === 429);
      expect(has429).toBe(true);
    });
  });
});
