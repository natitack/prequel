import { describe, it, expect, vi, afterEach } from 'vitest';
import { ApiError, requestEmpty, requestJson, type Parser } from '../src/api/index.js';
import { jsonResponse } from '@workers/react-ui/test-setup';

const okParser: Parser<{ ok: boolean }> = {
  safeParse: (data) => ({ success: true, data: data as { ok: boolean } }),
};
const failParser: Parser<never> = {
  safeParse: () => ({ success: false, error: new Error('bad shape') }),
};

function mockFetch(response: Response): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(response))
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('requestJson', () => {
  it('returns the parsed body on success', async () => {
    mockFetch(jsonResponse({ ok: true }));
    await expect(requestJson('/x', okParser)).resolves.toEqual({ ok: true });
  });

  it('sends credentials and the CSRF header, even against a caller init', async () => {
    const fetchSpy = vi.fn((_url: string | URL | Request, _init?: RequestInit) =>
      Promise.resolve(new Response('{}', { status: 200 }))
    );
    vi.stubGlobal('fetch', fetchSpy);
    await requestJson('/x', okParser, {
      method: 'POST',
      headers: { 'X-Requested-With': 'nope' } as HeadersInit,
    });
    const init = fetchSpy.mock.calls[0][1] as RequestInit;
    expect(init.credentials).toBe('include');
    expect(init.method).toBe('POST');
    // The CSRF header is `set` after the caller's, so it can't be clobbered.
    expect(new Headers(init.headers).get('X-Requested-With')).toBe('XMLHttpRequest');
  });

  /**
   * Caller headers are merged, not replaced: `Content-Type` must reach the server on a mutation,
   * or `zValidator('json')` validates an empty object instead of rejecting the request.
   */
  it('merges caller headers instead of replacing them', async () => {
    const fetchSpy = vi.fn((_url: string | URL | Request, _init?: RequestInit) =>
      Promise.resolve(new Response('{}', { status: 200 }))
    );
    vi.stubGlobal('fetch', fetchSpy);
    await requestJson('/x', okParser, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Custom': 'kept' },
      body: JSON.stringify({ name: 'Squat' }),
    });
    const headers = new Headers((fetchSpy.mock.calls[0][1] as RequestInit).headers);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('X-Custom')).toBe('kept');
    expect(headers.get('Accept')).toBe('application/json');
    expect(headers.get('X-Requested-With')).toBe('XMLHttpRequest');
  });

  it('throws ApiError carrying the HTTP status on non-2xx', async () => {
    mockFetch(new Response('nope', { status: 403 }));
    const err = await requestJson('/x', okParser).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(403);
  });

  it('throws a plain Error on schema mismatch', async () => {
    mockFetch(jsonResponse({ ok: 'not-bool' }));
    const err = await requestJson('/x', failParser).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(ApiError);
  });

  it('carries the error code of a JSON refusal, and null when there is none', async () => {
    mockFetch(jsonResponse({ error: 'budget_exhausted' }, 429));
    const coded = await requestJson('/x', okParser).catch((e: unknown) => e);
    expect(coded).toBeInstanceOf(ApiError);
    expect((coded as ApiError).code).toBe('budget_exhausted');
    expect((coded as ApiError).message).toBe('GET /x failed with 429');

    for (const body of ['nope', JSON.stringify({ error: { nested: true } }), JSON.stringify([])]) {
      mockFetch(new Response(body, { status: 500 }));
      const plain = await requestJson('/x', okParser).catch((e: unknown) => e);
      expect((plain as ApiError).status).toBe(500);
      expect((plain as ApiError).code).toBeNull();
    }
    expect(new ApiError(404, 'gone').code).toBeNull();
  });

  it('marks a maintenance refusal by its header or its body, and nothing else', async () => {
    mockFetch(
      new Response('<html>down</html>', { status: 503, headers: { 'X-Maintenance': 'true' } })
    );
    const stamped = (await requestJson('/x', okParser).catch((e: unknown) => e)) as ApiError;
    expect(stamped.maintenance).toBe(true);
    expect(stamped.code).toBeNull();

    mockFetch(jsonResponse({ error: 'maintenance' }, 503));
    const coded = (await requestJson('/x', okParser).catch((e: unknown) => e)) as ApiError;
    expect(coded.maintenance).toBe(true);

    mockFetch(jsonResponse({ error: 'service_unavailable' }, 503));
    const unconfigured = (await requestJson('/x', okParser).catch((e: unknown) => e)) as ApiError;
    expect(unconfigured.maintenance).toBe(false);

    expect(new ApiError(503, 'down').maintenance).toBe(false);
    expect(new ApiError(503, 'down', 'maintenance').maintenance).toBe(true);
  });

  it("sends the caller's credentials mode in place of the default", async () => {
    const fetchSpy = vi.fn((_url: string | URL | Request, _init?: RequestInit) =>
      Promise.resolve(new Response('{}', { status: 200 }))
    );
    vi.stubGlobal('fetch', fetchSpy);
    await requestJson('/x', okParser, { credentials: 'same-origin' });
    expect((fetchSpy.mock.calls[0][1] as RequestInit).credentials).toBe('same-origin');
  });

  it("bounds a read, and still honours the caller's abort", async () => {
    // A stalled GET on a phone waking with a dead connection would otherwise
    // never settle, and its query would hold a skeleton until a reload.
    const fetchSpy = vi.fn((_url: string | URL | Request, _init?: RequestInit) =>
      Promise.resolve(new Response('{}', { status: 200 }))
    );
    vi.stubGlobal('fetch', fetchSpy);
    await requestJson('/x', okParser);
    const bare = (fetchSpy.mock.calls[0][1] as RequestInit).signal;
    expect(bare).toBeInstanceOf(AbortSignal);
    expect(bare?.aborted).toBe(false);

    const caller = new AbortController();
    await requestJson('/x', okParser, { signal: caller.signal });
    const combined = (fetchSpy.mock.calls[1][1] as RequestInit).signal;
    caller.abort();
    expect(combined?.aborted).toBe(true);
  });

  it('leaves a write unbounded: abandoning it would not undo it', async () => {
    const fetchSpy = vi.fn((_url: string | URL | Request, _init?: RequestInit) =>
      Promise.resolve(new Response('{}', { status: 200 }))
    );
    vi.stubGlobal('fetch', fetchSpy);
    await requestJson('/x', okParser, { method: 'POST', body: '{}' });
    expect((fetchSpy.mock.calls[0][1] as RequestInit).signal).toBeUndefined();
  });
});

describe('requestEmpty', () => {
  it('resolves on a 204 without reading a body', async () => {
    const response = new Response(null, { status: 204 });
    const json = vi.spyOn(response, 'json');
    const fetchSpy = vi.fn((_url: string | URL | Request, _init?: RequestInit) =>
      Promise.resolve(response)
    );
    vi.stubGlobal('fetch', fetchSpy);

    await expect(
      requestEmpty('/x/1', { method: 'DELETE', credentials: 'same-origin' })
    ).resolves.toBeUndefined();
    expect(json).not.toHaveBeenCalled();

    const init = fetchSpy.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe('DELETE');
    expect(init.credentials).toBe('same-origin');
    expect(new Headers(init.headers).get('X-Requested-With')).toBe('XMLHttpRequest');
  });

  it('sends cookies by default and throws ApiError with the code on a refusal', async () => {
    const fetchSpy = vi.fn((_url: string | URL | Request, _init?: RequestInit) =>
      Promise.resolve(jsonResponse({ error: 'not_found' }, 404))
    );
    vi.stubGlobal('fetch', fetchSpy);
    const err = await requestEmpty('/x/1', { method: 'DELETE' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(404);
    expect((err as ApiError).code).toBe('not_found');
    expect((err as ApiError).message).toBe('DELETE /x/1 failed with 404');
    expect((fetchSpy.mock.calls[0][1] as RequestInit).credentials).toBe('include');
  });
});
