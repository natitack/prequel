import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { requestBlob } from '../src/api/download';
import { jsonResponse } from '@workers/react-ui/test-setup';
import { ApiError } from '../src/api/request';

describe('requestBlob', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  function ok(body = 'PDFBYTES'): Response {
    return new Response(body, { status: 200, headers: { 'Content-Type': 'application/pdf' } });
  }

  it('returns the body as a Blob', async () => {
    fetchMock.mockResolvedValue(ok());
    const blob = await requestBlob('/api/x');
    expect(await blob.text()).toBe('PDFBYTES');
  });

  it('sends credentials and the CSRF proof the gateway requires', async () => {
    fetchMock.mockResolvedValue(ok());
    await requestBlob('/api/x');

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get('X-Requested-With')).toBe('XMLHttpRequest');
  });

  it('sets Accept when asked, and omits it otherwise', async () => {
    fetchMock.mockResolvedValue(ok());
    await requestBlob('/api/x', 'application/pdf');
    expect(new Headers(fetchMock.mock.calls[0][1].headers).get('Accept')).toBe('application/pdf');

    fetchMock.mockResolvedValue(ok());
    await requestBlob('/api/y');
    expect(new Headers(fetchMock.mock.calls[1][1].headers).get('Accept')).toBeNull();
  });

  // `X-Requested-With` is `set` after the caller's headers, as requestJson does it.
  it('does not let a caller clobber X-Requested-With', async () => {
    fetchMock.mockResolvedValue(ok());
    await requestBlob('/api/x', undefined, {
      headers: { 'X-Requested-With': 'evil' },
    });
    expect(new Headers(fetchMock.mock.calls[0][1].headers).get('X-Requested-With')).toBe(
      'XMLHttpRequest'
    );
  });

  /**
   * The reason this exists rather than a plain `<a href>`: these endpoints
   * return JSON on failure, and a link would navigate the browser onto it.
   * Throwing before the body is read means nothing can be saved as a "file".
   */
  it('throws ApiError on non-2xx without reading the body', async () => {
    const body = jsonResponse({ error: 'boom' }, 500);
    const spy = vi.spyOn(body, 'blob');
    fetchMock.mockResolvedValue(body);

    await expect(requestBlob('/api/x')).rejects.toBeInstanceOf(ApiError);
    expect(spy).not.toHaveBeenCalled();
  });

  it('carries the status on the thrown error', async () => {
    fetchMock.mockResolvedValue(new Response('nope', { status: 404 }));
    await expect(requestBlob('/api/x')).rejects.toMatchObject({ status: 404 });
  });

  it('marks a refusal from a maintenance gate by its header', async () => {
    fetchMock.mockResolvedValue(
      new Response('<html></html>', { status: 503, headers: { 'X-Maintenance': 'true' } })
    );
    await expect(requestBlob('/api/x')).rejects.toMatchObject({ status: 503, maintenance: true });
  });
});
