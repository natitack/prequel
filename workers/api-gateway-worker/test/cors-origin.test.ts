/**
 * Deployed CORS origin matching. A hostname that merely contains `localhost` is not a loopback
 * host, so `https://localhost.attacker-controlled.com` is refused with credentials in production.
 * Vitest runs as `local`, where a loopback origin is correct, so each case overrides it.
 */

import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import { LOCAL_FRONT_DOOR_PORT, getProduct, type EnvName } from '@workers/product-manifest';
import app from '../src/index.js';
import type { Env } from '../src/env.js';

/** A CORS preflight with an environment overlay, sent as the notes SPA's proxy does. */
async function preflight(origin: string, overrides: Partial<Env> = {}): Promise<Response> {
  const overlaid = { ...(env as unknown as Env), ...overrides };
  // A request naming no product is refused before CORS runs, so it names the notes app.
  const notesApex = getProduct('notes').domains[overlaid.ENVIRONMENT as EnvName].apex;
  const request = new Request('http://localhost/', {
    method: 'OPTIONS',
    headers: {
      'X-Forwarded-Host': new URL(notesApex).host,
      Origin: origin,
      'Access-Control-Request-Method': 'GET',
      'Access-Control-Request-Headers': 'Content-Type',
    },
  });
  return app.fetch(request, overlaid as unknown as Env);
}

const allowOrigin = (res: Response): string | null =>
  res.headers.get('Access-Control-Allow-Origin');

describe('CORS origin matching in deployed environments', () => {
  const PROD: Partial<Env> = {
    ENVIRONMENT: 'production',
    ALLOWED_ORIGINS: 'https://partner.example',
  };

  describe('the substring bug — hostnames that merely CONTAIN a loopback name', () => {
    // Each was reflected by the old predicate, and all are attacker-registrable.
    const attackerOrigins = [
      'https://localhost.attacker-controlled.com',
      'https://my-localhost.evil.tld',
      'https://127.0.0.1.nip.io',
      'https://localhost.partner.example.evil.tld',
      'https://not-127.0.0.1-really.example',
    ];

    for (const origin of attackerOrigins) {
      it(`denies ${origin}`, async () => {
        const res = await preflight(origin, PROD);
        expect(allowOrigin(res)).toBeNull();
      });
    }

    it('denies them in staging too, not just production', async () => {
      const res = await preflight('https://localhost.attacker-controlled.com', {
        ...PROD,
        ENVIRONMENT: 'staging',
      } as Partial<Env>);
      expect(allowOrigin(res)).toBeNull();
    });
  });

  describe('real loopback origins are local-only', () => {
    it('denies http://localhost:5173 in production', async () => {
      const res = await preflight('http://localhost:5173', PROD);
      expect(allowOrigin(res)).toBeNull();
    });

    it('reflects http://localhost:5173 in local', async () => {
      const res = await preflight('http://localhost:5173', {
        ENVIRONMENT: 'local',
      });
      expect(allowOrigin(res)).toBe('http://localhost:5173');
    });

    it('reflects any loopback port in local (ports are deliberately not pinned)', async () => {
      const res = await preflight('http://localhost:5275', {
        ENVIRONMENT: 'local',
      });
      expect(allowOrigin(res)).toBe('http://localhost:5275');
    });

    it('reflects a front-door hostname in local, on any slot', async () => {
      for (const origin of [
        `http://notes.localhost:${LOCAL_FRONT_DOOR_PORT}`,
        `http://notes-vite.s2.localhost:${LOCAL_FRONT_DOOR_PORT}`,
      ]) {
        expect(allowOrigin(await preflight(origin, { ENVIRONMENT: 'local' }))).toBe(origin);
      }
    });

    it('denies a front-door hostname outside local, and a lookalike inside it', async () => {
      expect(
        allowOrigin(await preflight(`http://notes.localhost:${LOCAL_FRONT_DOOR_PORT}`, PROD))
      ).toBeNull();
      const res = await preflight('http://notes.localhost.evil.com', { ENVIRONMENT: 'local' });
      expect(allowOrigin(res)).toBeNull();
    });

    it('reflects 127.0.0.1 in local', async () => {
      const res = await preflight('http://127.0.0.1:8791', {
        ENVIRONMENT: 'local',
      });
      expect(allowOrigin(res)).toBe('http://127.0.0.1:8791');
    });
  });

  describe('no subdomain suffix match', () => {
    it("denies an https subdomain of the product's own apex", async () => {
      const apex = new URL(getProduct('notes').domains.production.apex).host;
      const res = await preflight(`https://alice.${apex}`, PROD);
      expect(allowOrigin(res)).toBeNull();
    });

    it('ignores a stray BASE_DOMAIN var on a deployed worker', async () => {
      // Only ALLOWED_ORIGINS widens the list; a var set by hand on the dashboard is inert.
      const res = await preflight('https://x.example.org', {
        ...PROD,
        BASE_DOMAIN: 'example.org',
      } as unknown as Partial<Env>);
      expect(allowOrigin(res)).toBeNull();
    });

    it('denies a subdomain of an ALLOWED_ORIGINS entry', async () => {
      const res = await preflight('https://alice.partner.example', PROD);
      expect(allowOrigin(res)).toBeNull();
    });
  });

  describe('ALLOWED_ORIGINS', () => {
    it('reflects an origin from the explicit list', async () => {
      const res = await preflight('https://partner.example', PROD);
      expect(allowOrigin(res)).toBe('https://partner.example');
    });

    it('tolerates whitespace around CSV entries', async () => {
      const res = await preflight('https://partner.example', {
        ...PROD,
        ALLOWED_ORIGINS: 'https://other.example,  https://partner.example ',
      });
      expect(allowOrigin(res)).toBe('https://partner.example');
    });

    it('denies an origin not in the list', async () => {
      const res = await preflight('https://evil.example.com', PROD);
      expect(allowOrigin(res)).toBeNull();
    });
  });

  describe('malformed Origin values', () => {
    for (const origin of [
      'not-a-url',
      'https://partner.example/path',
      'https://user:pass@partner.example',
      'https://partner.example/',
    ]) {
      it(`denies ${JSON.stringify(origin)}`, async () => {
        const res = await preflight(origin, PROD);
        expect(allowOrigin(res)).toBeNull();
      });
    }
  });
});
