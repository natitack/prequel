/**
 * `@workers/react-ui/test-setup`, which every UI suite builds on: a broken helper here fails
 * tests everywhere for a reason none of them names.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installMatchMedia, installPortalRoot, jsonResponse, routeFetch } from '../src/test-setup';

describe('installDomMocks', () => {
  it('answers every query narrow', () => {
    expect(window.matchMedia('(min-width: 1024px)').matches).toBe(false);
  });

  it('puts the narrow matchMedia back after a test that replaced it', () => {
    installMatchMedia(true);
    expect(window.matchMedia('(min-width: 1024px)').matches).toBe(true);
  });

  it('is narrow again in the next test', () => {
    expect(window.matchMedia('(min-width: 1024px)').matches).toBe(false);
  });
});

describe('installMatchMedia', () => {
  let media: ReturnType<typeof installMatchMedia> | undefined;
  afterEach(() => media?.restore());

  it('answers every query the same, and tells listeners when that changes', () => {
    media = installMatchMedia(false);
    const query = window.matchMedia('(min-width: 768px)');
    const heard: boolean[] = [];
    const listener = (event: MediaQueryListEvent) => heard.push(event.matches);
    query.addEventListener('change', listener);
    expect(query.matches).toBe(false);

    media.fireChange(true);
    expect(query.matches).toBe(true);
    expect(heard).toEqual([true]);

    query.removeEventListener('change', listener);
    media.fireChange(false);
    expect(heard).toEqual([true]);
  });

  it('answers per query, which is how a desktop is described', () => {
    media = installMatchMedia((query) => query.includes('min-width'));
    const wide = window.matchMedia('(min-width: 1024px)');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const heard: boolean[] = [];
    reduced.addEventListener('change', (event) => heard.push(event.matches));
    expect(wide.matches).toBe(true);
    expect(reduced.matches).toBe(false);

    media.fireChange((query) => query.includes('reduced-motion'));
    expect(wide.matches).toBe(false);
    expect(heard).toEqual([true]);
  });

  it('puts back the matchMedia it replaced', () => {
    const before = window.matchMedia;
    const installed = installMatchMedia(true);
    expect(window.matchMedia).not.toBe(before);
    installed.restore();
    expect(window.matchMedia).toBe(before);
  });
});

describe('installPortalRoot', () => {
  installPortalRoot();

  it('mounts #app-portal-root before each test', () => {
    expect(document.getElementById('app-portal-root')).toBeInTheDocument();
    expect(document.querySelectorAll('#app-portal-root')).toHaveLength(1);
  });

  describe('installed again in a nested describe', () => {
    installPortalRoot();

    it('still mounts one root', () => {
      expect(document.querySelectorAll('#app-portal-root')).toHaveLength(1);
    });
  });
});

describe('outside installPortalRoot', () => {
  it('has no portal root left over', () => {
    expect(document.getElementById('app-portal-root')).toBeNull();
  });
});

describe('routeFetch', () => {
  const mock = vi.fn();
  afterEach(() => mock.mockReset());
  const get = async (url: string, init?: RequestInit) =>
    ((await mock(url, init)) as Response).json() as Promise<unknown>;

  it('answers from the first route that matches, in order', async () => {
    routeFetch(
      [
        ['/workouts/by-date/', { workout: 'today' }],
        ['/workouts', { workouts: [] }],
      ],
      { mock }
    );
    await expect(get('/api/workouts/by-date/2026-08-02')).resolves.toEqual({ workout: 'today' });
    await expect(get('/api/workouts?limit=3')).resolves.toEqual({ workouts: [] });
  });

  it('matches a RegExp or a predicate, and answers from a function', async () => {
    routeFetch(
      [
        [({ method }) => method === 'DELETE', { deleted: true }],
        [/\/exercises\/([^/]+)$/, ({ path }) => ({ id: path.split('/').pop() })],
      ],
      { mock }
    );
    await expect(get('/api/exercises/ex_1', { method: 'delete' })).resolves.toEqual({
      deleted: true,
    });
    await expect(get('/api/exercises/ex_2?view=full')).resolves.toEqual({ id: 'ex_2' });
  });

  it('sends a Response as it is, for a status', async () => {
    routeFetch([['/settings', () => jsonResponse({ error: 'down' }, 503)]], { mock });
    const res = (await mock('/api/settings')) as Response;
    expect(res.status).toBe(503);
  });

  it('records every call with its path and method', async () => {
    const { calls } = routeFetch([['/', {}]], { mock });
    await mock('/api/sets?x=1', { method: 'POST', body: '{}' });
    await mock(new Request('http://localhost/api/log', { method: 'PUT' }));
    expect(calls.map(({ path, method }) => [path, method])).toEqual([
      ['/api/sets', 'POST'],
      ['/api/log', 'PUT'],
    ]);
    expect(calls[0]?.init?.body).toBe('{}');
  });

  it('answers an unrouted call with a 500 that names it, or with the fallback given', async () => {
    routeFetch([], { mock });
    const res = (await mock('/api/nowhere')) as Response;
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({ error: 'no route for GET /api/nowhere' });

    routeFetch([], { mock, fallback: () => ({ quiet: true }) });
    await expect(get('/api/nowhere')).resolves.toEqual({ quiet: true });
  });
});
