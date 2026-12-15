/**
 * Client error reporting. The SPA POSTs to its own origin, so no ad blocker or CSP entry blocks it.
 * Every failure resolves to "no report": a throw would escalate past the calling error boundary.
 */

/** Hard cap per page load. A crash loop must not become a write loop. */
const MAX_REPORTS_PER_PAGE = 5;

const MAX_MESSAGE_CHARS = 500;
const MAX_STACK_CHARS = 2000;
const MAX_COMPONENT_STACK_CHARS = 2000;

let sent = 0;
const seen = new Set<string>();

export interface ClientErrorReport {
  message: string;
  stack?: string;
  componentStack?: string;
  app: string;
  path: string;
}

function clamp(value: string | undefined, max: number): string | undefined {
  if (value === undefined || value === '') return undefined;
  return value.length <= max ? value : `${value.slice(0, max)}…`;
}

/** A stack's first few frames: a full stack is unbounded, and its head identifies the failure. */
function stackHead(stack: string | undefined): string | undefined {
  if (stack === undefined) return undefined;
  return clamp(stack.split('\n').slice(0, 5).join('\n'), MAX_STACK_CHARS);
}

export function __resetClientErrorReporting(): void {
  sent = 0;
  seen.clear();
}

export function reportClientError(input: {
  error: Error;
  app: string;
  componentStack?: string;
  fetchImpl?: typeof fetch;
  path?: string;
}): boolean {
  try {
    if (sent >= MAX_REPORTS_PER_PAGE) return false;

    const key = input.error.message;
    if (seen.has(key)) return false;
    seen.add(key);
    sent += 1;

    const body: ClientErrorReport = {
      message: clamp(input.error.message, MAX_MESSAGE_CHARS) ?? 'Unknown error',
      stack: stackHead(input.error.stack),
      componentStack: clamp(input.componentStack, MAX_COMPONENT_STACK_CHARS),
      app: input.app,
      // Pathname only: a query string can carry a token, a search term, or an email.
      path: input.path ?? (typeof window === 'undefined' ? '' : window.location.pathname),
    };

    const doFetch = input.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
    if (doFetch === undefined) return false;

    void doFetch('/api/client-errors', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Stamped so the gateway's CSRF middleware accepts this cookie-bearing write.
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => undefined);

    return true;
  } catch {
    // A reporter that throws would escalate out of the error boundary and blank the page.
    return false;
  }
}
