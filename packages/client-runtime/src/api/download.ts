/**
 * Fetches a binary response under the SPA's credential and CSRF contract. A plain `<a href>` would
 * navigate to a page of error JSON on failure, so a failure stays a caught exception.
 */
import { refusal } from './request.js';

/**
 * GET `url` and return the body as a Blob. Throws `ApiError` on a non-2xx before reading the body,
 * so an error payload is never handed over as a file. `X-Requested-With` is set last, as the proof.
 */
export async function requestBlob(url: string, accept?: string, init?: RequestInit): Promise<Blob> {
  const headers = new Headers(init?.headers);
  if (accept !== undefined) headers.set('Accept', accept);
  headers.set('X-Requested-With', 'XMLHttpRequest');

  const response = await fetch(url, { credentials: 'include', ...init, headers });

  if (!response.ok) {
    throw refusal(response, `${init?.method ?? 'GET'} ${url} failed with ${response.status}`, null);
  }

  return response.blob();
}
