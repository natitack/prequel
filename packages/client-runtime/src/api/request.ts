/** Credentialed JSON fetch for SPA clients: one `ApiError`, one parser type, one CSRF contract. */

import { withTimeout } from './timeout.js';

const MAINTENANCE_HEADER = 'X-Maintenance';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string | null;
  /** Whether a maintenance gate answered: its 503 is not an unconfigured owner list's. */
  readonly maintenance: boolean;

  constructor(
    status: number,
    message: string,
    code: string | null = null,
    maintenance = code === 'maintenance'
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.maintenance = maintenance;
  }
}

export function refusal(response: Response, message: string, code: string | null): ApiError {
  const stamped = response.headers.get(MAINTENANCE_HEADER) === 'true';
  return new ApiError(response.status, message, code, stamped || code === 'maintenance');
}

export interface Parser<T> {
  safeParse(data: unknown): { success: true; data: T } | { success: false; error: Error };
}

async function errorCode(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.json();
    if (typeof body === 'object' && body !== null && 'error' in body) {
      return typeof body.error === 'string' ? body.error : null;
    }
  } catch {
    // Not JSON, or no body at all: the status alone identifies the refusal.
  }
  return null;
}

/** Read timeout: a stalled GET is aborted so it fails and retries; writes are not bounded. */
const READ_TIMEOUT_MS = 30_000;

async function send(url: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  headers.set('X-Requested-With', 'XMLHttpRequest');

  const isRead = (init?.method ?? 'GET').toUpperCase() === 'GET';
  const signal = isRead ? withTimeout(init?.signal, READ_TIMEOUT_MS) : init?.signal;
  const response = await fetch(url, { credentials: 'include', ...init, headers, signal });
  if (!response.ok) {
    throw refusal(
      response,
      `${init?.method ?? 'GET'} ${url} failed with ${response.status}`,
      await errorCode(response)
    );
  }
  return response;
}

/**
 * Fetches `url`, validates its JSON body with `schema`, and sends the CSRF proof.
 * Merges the caller's headers: replacing them dropped `Content-Type` on every mutation.
 */
export async function requestJson<T>(
  url: string,
  schema: Parser<T>,
  init?: RequestInit
): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('Accept', 'application/json');
  const response = await send(url, { ...init, headers });
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error(`Unexpected response shape from ${url}`);
  }
  return parsed.data;
}

/** A call with no body to read, such as a 204 from a delete: the body is left unread. */
export async function requestEmpty(url: string, init?: RequestInit): Promise<void> {
  await send(url, init);
}
