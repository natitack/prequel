/** Session-gated `/preferences`, reached from the notes origin. */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { env } from 'cloudflare:workers';
import { DEFAULT_PREFERENCES } from '@workers/shared';
import { warmUpBudget } from '../../src/test-helpers/fs-scaled-budget';
import {
  cleanupTestData,
  createProductSession,
  fetchAs,
  productFetch,
  productHost,
} from '../helpers';

const notesFetch = fetchAs('notes');

/** A request from the notes origin carrying `cookie` (and the CSRF header). */
function authenticatedFetch(url: string, cookie: string, init: RequestInit = {}) {
  return productFetch(productHost('notes'), new URL(url).pathname, { ...init, cookie });
}

// The first request pays the Better Auth singleton init; pay it here, not in a timed test.
beforeAll(async () => {
  await notesFetch('http://localhost/');
}, warmUpBudget(env));

describe('Unauthenticated requests', () => {
  it('GET /preferences returns 401', async () => {
    const response = await notesFetch('http://localhost/preferences');
    expect(response.status).toBe(401);
  });

  it('PUT /preferences returns 401', async () => {
    const response = await notesFetch('http://localhost/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ theme: 'dark' }),
    });
    expect(response.status).toBe(401);
  });
});

describe('Authenticated requests', () => {
  let cookie: string;

  beforeAll(async () => {
    await cleanupTestData();
    cookie = await createProductSession('notes', {
      email: 'admin@example.com',
      name: 'Admin User',
    });
  });

  afterAll(async () => {
    await cleanupTestData();
  });

  describe('Preferences Routes', () => {
    describe('GET /preferences', () => {
      it('returns default preferences for new user', async () => {
        const response = await authenticatedFetch('http://localhost/preferences', cookie);
        expect(response.status).toBe(200);

        const data = (await response.json()) as Record<string, unknown>;
        expect(data).toBeDefined();
        expect(typeof data).toBe('object');
      });
    });

    describe('PUT /preferences', () => {
      it('stores and returns updated preferences', async () => {
        const prefs = {
          version: 2,
          theme: {
            mode: 'dark',
            primaryHue: 200,
            lightness: 60,
            chroma: 20,
            harmony: 'triadic',
          },
        };

        const response = await authenticatedFetch('http://localhost/preferences', cookie, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(prefs),
        });
        expect(response.status).toBe(200);

        const data = (await response.json()) as {
          success: boolean;
          preferences: Record<string, unknown>;
        };
        expect(data.success).toBe(true);
        expect(data.preferences).toBeDefined();
      });
    });

    describe('GET after PUT', () => {
      it('returns previously stored preferences', async () => {
        const prefs = {
          version: 2,
          theme: {
            mode: 'dark',
            primaryHue: 200,
            lightness: 60,
            chroma: 20,
            harmony: 'complementary',
          },
        };

        await authenticatedFetch('http://localhost/preferences', cookie, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(prefs),
        });

        const response = await authenticatedFetch('http://localhost/preferences', cookie);
        expect(response.status).toBe(200);

        const data = (await response.json()) as {
          version: number;
          theme: { mode: string; primaryHue: number; harmony: string };
        };
        expect(data.version).toBe(2);
        expect(data.theme.mode).toBe('dark');
        expect(data.theme.primaryHue).toBe(200);
        expect(data.theme.harmony).toBe('complementary');
      });
    });

    describe('v1 → v2 migration', () => {
      it('migrates a pre-seeded v1 blob with accentHue to v2 with primaryHue + ui defaults', async () => {
        // A legacy v1 blob is written through the binding, not through the route.
        const authResponse = await authenticatedFetch('http://localhost/preferences', cookie);
        expect(authResponse.status).toBe(200);

        // The user id is found by listing the KV namespace after a v2 write.
        const sentinel = {
          version: 2,
          theme: {
            mode: 'light',
            primaryHue: 42,
            lightness: 59,
            chroma: 19,
            harmony: 'triadic',
          },
        };
        await authenticatedFetch('http://localhost/preferences', cookie, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(sentinel),
        });
        const listing = await env.PREFERENCES_KV.list({ prefix: 'prefs:' });
        expect(listing.keys.length).toBeGreaterThan(0);
        const key = listing.keys[0].name;

        // Overwrite with a legacy v1 blob (accentHue, empty ui).
        const v1Blob = {
          version: 1,
          theme: {
            mode: 'system',
            accentHue: 200,
            lightness: 59,
            chroma: 19,
            harmony: 'triadic',
          },
          ui: {},
        };
        await env.PREFERENCES_KV.put(key, JSON.stringify(v1Blob));

        const response = await authenticatedFetch('http://localhost/preferences', cookie);
        expect(response.status).toBe(200);

        const data = (await response.json()) as {
          version: number;
          theme: {
            mode: string;
            primaryHue?: number;
            accentHue?: number;
            harmony: string;
          };
          ui: {
            radius: number;
            fontSans: string;
            iconSet: string;
            preset: string | null;
          };
        };

        expect(data.version).toBe(2);
        expect(data.theme.primaryHue).toBe(200);
        expect(data.theme).not.toHaveProperty('accentHue');
        expect(data.ui.radius).toBe(0.5);
        // `density` is dropped, not defaulted: a schema that still wrote it must fail.
        expect(data.ui).not.toHaveProperty('density');
        // fontSans defaults to 'plex' in the shared preferences schema.
        expect(data.ui.fontSans).toBe('plex');
        expect(data.ui.iconSet).toBe('lucide');
        expect(data.ui.preset).toBeNull();
      });

      it('answers the defaults when the stored blob no longer parses', async () => {
        await authenticatedFetch('http://localhost/preferences', cookie);
        const listing = await env.PREFERENCES_KV.list({ prefix: 'prefs:' });
        await env.PREFERENCES_KV.put(
          listing.keys[0].name,
          JSON.stringify({ version: 2, theme: 7 })
        );

        const response = await authenticatedFetch('http://localhost/preferences', cookie);
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual(DEFAULT_PREFERENCES);
      });

      it('round-trips unknown forward-compat top-level fields via passthrough', async () => {
        const v2WithFuture = {
          version: 2,
          theme: {
            mode: 'dark',
            primaryHue: 235,
            lightness: 60,
            chroma: 20,
            harmony: 'triadic',
          },
          ui: {
            radius: 0.5,
            fontSans: 'system',
            iconSet: 'lucide',
            preset: null,
          },
          futureFlag: 'x',
        };

        const putResponse = await authenticatedFetch('http://localhost/preferences', cookie, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(v2WithFuture),
        });
        expect(putResponse.status).toBe(200);

        const getResponse = await authenticatedFetch('http://localhost/preferences', cookie);
        expect(getResponse.status).toBe(200);
        const data = (await getResponse.json()) as Record<string, unknown>;
        expect(data.version).toBe(2);
        expect(data.futureFlag).toBe('x');
      });
    });
  });
});
