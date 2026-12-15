/** `/notes/*`: a session-gated passthrough to notes-worker, carrying the signed-in user. */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { env } from 'cloudflare:workers';
import type { UserContext } from '@workers/shared';
import { warmUpBudget } from '../../src/test-helpers/fs-scaled-budget';
import { cleanupTestData, createProductSession, productFetch, productHost } from '../helpers.js';

const NOTES = productHost('notes');

/** What the notes-worker fake echoes back. */
interface Forwarded {
  method: string;
  path: string;
  search: string;
  body: string | null;
  contentType: string | null;
  userContext: string | null;
  signed: boolean;
  cookie: string | null;
}

const decodeUser = (header: string | null): UserContext =>
  JSON.parse(atob(header ?? '')) as UserContext;

beforeAll(async () => {
  // The first request pays the worker's module-graph import.
  await productFetch(NOTES, '/');
}, warmUpBudget(env));

describe('without a session', () => {
  it.each([
    ['GET', '/notes'],
    ['GET', '/notes/abc'],
    ['POST', '/notes'],
    ['DELETE', '/notes/abc'],
  ])('%s %s is 401, and nothing is forwarded', async (method, path) => {
    const res = await productFetch(NOTES, path, { method });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Unauthorized - No valid session' });
  });

  it('401s a cookie that names no session', async () => {
    const res = await productFetch(NOTES, '/notes', { cookie: 'notes.session_token=forged' });
    expect(res.status).toBe(401);
  });
});

describe('with a session', () => {
  let cookie: string;

  beforeAll(async () => {
    await cleanupTestData();
    cookie = await createProductSession('notes', { email: 'writer@example.com' });
  });

  afterAll(async () => {
    await cleanupTestData();
  });

  it('forwards GET /notes with its query, signed, as the signed-in user', async () => {
    const res = await productFetch(NOTES, '/notes?limit=5&q=draft', { cookie });
    expect(res.status).toBe(200);
    const seen = (await res.json()) as Forwarded;
    expect(seen).toMatchObject({
      method: 'GET',
      path: '/notes',
      search: '?limit=5&q=draft',
      body: null,
      signed: true,
    });
    const user = decodeUser(seen.userContext);
    expect(user.email).toBe('writer@example.com');
    expect(typeof user.userId).toBe('string');
  });

  it('forwards POST /notes/abc with its JSON body and the rewritten path', async () => {
    const note = { title: 'Groceries', body: 'eggs, flour' };
    const res = await productFetch(NOTES, '/notes/abc', {
      cookie,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(note),
    });
    expect(res.status).toBe(200);
    const seen = (await res.json()) as Forwarded;
    expect(seen).toMatchObject({
      method: 'POST',
      path: '/notes/abc',
      search: '',
      contentType: 'application/json',
      signed: true,
    });
    expect(JSON.parse(seen.body ?? '')).toEqual(note);
    expect(decodeUser(seen.userContext).email).toBe('writer@example.com');
  });

  it.each(['PUT', 'PATCH', 'DELETE'])('forwards %s with its method', async (method) => {
    const res = await productFetch(NOTES, '/notes/abc', {
      cookie,
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'DELETE' ? undefined : '{}',
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Forwarded).method).toBe(method);
  });

  it("never forwards the browser's cookie", async () => {
    const res = await productFetch(NOTES, '/notes', { cookie });
    expect(((await res.json()) as Forwarded).cookie).toBeNull();
  });

  it('returns only the allow-listed response headers', async () => {
    const res = await productFetch(NOTES, '/notes', { cookie });
    expect(res.headers.get('Content-Type')).toMatch(/^application\/json/);
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    expect(res.headers.get('Set-Cookie')).toBeNull();
    expect(res.headers.get('X-Notes-Internal')).toBeNull();
  });

  it("passes notes-worker's status and body through", async () => {
    const res = await productFetch(NOTES, '/notes/missing', { cookie });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });

  it('refuses a state-changing call without the CSRF header', async () => {
    const res = await productFetch(NOTES, '/notes/abc', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(res.status).toBe(403);
  });
});
