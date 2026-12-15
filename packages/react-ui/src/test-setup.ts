/**
 * What every UI suite shares. It imports vitest and Testing Library, so nothing else under `src/`
 * may import it; vitest.config.ts excludes it from coverage.
 */
import { act } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

const mockFetch = vi.fn();

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

type ChangeListener = (event: MediaQueryListEvent) => void;

/** Whether a media query matches: one answer for every query, or one per query. */
export type MediaMatcher = boolean | ((query: string) => boolean);

export interface MatchMediaController {
  /** Changes the answer and tells every listener, inside `act`. */
  fireChange: (next: MediaMatcher) => void;
  restore: () => void;
}

function setMatchMedia(value: unknown): void {
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value });
}

function narrowMediaQueryList(query: string) {
  return {
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  };
}

/**
 * Replaces `window.matchMedia` with a test-controlled one. `installDomMocks` puts the narrow one
 * back after every test; `restore()` is for a test that switches back part-way through.
 */
export function installMatchMedia(matches: MediaMatcher): MatchMediaController {
  const previous = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  const listeners = new Map<ChangeListener, string>();
  let current = matches;
  const answer = (query: string) => (typeof current === 'function' ? current(query) : current);

  setMatchMedia(
    vi.fn((query: string) => ({
      get matches() {
        return answer(query);
      },
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: ChangeListener) => listeners.set(listener, query),
      removeEventListener: (_type: string, listener: ChangeListener) => listeners.delete(listener),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
  );

  return {
    fireChange: (next) => {
      current = next;
      act(() => {
        for (const [listener, query] of listeners) {
          listener({ matches: answer(query), media: query } as MediaQueryListEvent);
        }
      });
    },
    restore: () => {
      if (previous) Object.defineProperty(window, 'matchMedia', previous);
      else Reflect.deleteProperty(window, 'matchMedia');
    },
  };
}

class MockIntersectionObserver implements IntersectionObserver {
  readonly root: Element | null = null;
  readonly rootMargin: string = '';
  readonly scrollMargin: string = '';
  readonly thresholds: ReadonlyArray<number> = [];
  observe = vi.fn();
  disconnect = vi.fn();
  unobserve = vi.fn();
  takeRecords = vi.fn().mockReturnValue([]);
}

class MockResizeObserver implements ResizeObserver {
  observe = vi.fn();
  disconnect = vi.fn();
  unobserve = vi.fn();
}

/**
 * The browser APIs happy-dom lacks or Base UI needs answered, with every media query narrow. Call
 * it from a setup file: its `afterEach` undoes `installMatchMedia`.
 */
export function installDomMocks(): void {
  const narrow = vi.fn(narrowMediaQueryList);
  setMatchMedia(narrow);
  afterEach(() => setMatchMedia(narrow));

  Object.defineProperty(window, 'IntersectionObserver', {
    writable: true,
    value: MockIntersectionObserver,
  });
  Object.defineProperty(window, 'ResizeObserver', { writable: true, value: MockResizeObserver });
  if (typeof globalThis.PointerEvent === 'undefined') {
    class MockPointerEvent extends MouseEvent {
      readonly pointerId: number;
      readonly width: number;
      readonly height: number;
      readonly pressure: number;
      readonly tiltX: number;
      readonly tiltY: number;
      readonly pointerType: string;
      readonly isPrimary: boolean;

      constructor(type: string, params: PointerEventInit = {}) {
        super(type, params);
        this.pointerId = params.pointerId ?? 0;
        this.width = params.width ?? 1;
        this.height = params.height ?? 1;
        this.pressure = params.pressure ?? 0;
        this.tiltX = params.tiltX ?? 0;
        this.tiltY = params.tiltY ?? 0;
        this.pointerType = params.pointerType ?? '';
        this.isPrimary = params.isPrimary ?? false;
      }
    }
    globalThis.PointerEvent = MockPointerEvent as unknown as typeof globalThis.PointerEvent;
  }
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn().mockReturnValue(false);
  Element.prototype.scrollIntoView = vi.fn();
}

/** `installDomMocks`, plus `mockFetch` as the global `fetch`. Returns the fetch mock. */
export function installBrowserMocks(): typeof mockFetch {
  installDomMocks();
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: mockFetch,
  });
  return mockFetch;
}

/** `src/lib/portal.ts` looks overlays' container up by this id. */
const PORTAL_ROOT_ID = 'app-portal-root';

/** Mounts the portal root before each test of the calling `describe`, and removes it after. */
export function installPortalRoot(): void {
  beforeEach(() => {
    if (document.getElementById(PORTAL_ROOT_ID)) return;
    const root = document.createElement('div');
    root.id = PORTAL_ROOT_ID;
    document.body.appendChild(root);
  });
  afterEach(() => {
    document.getElementById(PORTAL_ROOT_ID)?.remove();
  });
}

export interface FetchCall {
  url: string;
  /** The URL's path, without its query string. */
  path: string;
  method: string;
  init?: RequestInit;
}

/** A `Response`, or any other value, which goes out as a 200 JSON body. */
type FetchReply = object | string | number | boolean | null;

/** The first route whose matcher accepts a call answers it; a string matches a URL substring. */
export type FetchRoute = readonly [
  match: string | RegExp | ((call: FetchCall) => boolean),
  reply: FetchReply | ((call: FetchCall) => FetchReply),
];

function matches(match: FetchRoute[0], call: FetchCall): boolean {
  if (typeof match === 'string') return call.url.includes(match);
  if (match instanceof RegExp) return match.test(call.url);
  return match(call);
}

function replyTo(call: FetchCall, reply: FetchRoute[1]): FetchReply {
  return typeof reply === 'function' ? (reply as (call: FetchCall) => FetchReply)(call) : reply;
}

export interface RouteFetchOptions {
  /** Defaults to `mockFetch`, the global `fetch` after `installBrowserMocks`. */
  mock?: typeof mockFetch;
  /** Answers a call no route matches. Defaults to a 500 naming the URL. */
  fallback?: (call: FetchCall) => FetchReply;
}

/**
 * Answers `fetch` from an ordered route table and records every call. A `Response` body reads
 * once, so a route that answers it more than once gives it from a function.
 */
export function routeFetch(
  routes: readonly FetchRoute[],
  {
    mock = mockFetch,
    fallback = ({ method, url }) => jsonResponse({ error: `no route for ${method} ${url}` }, 500),
  }: RouteFetchOptions = {}
): { calls: FetchCall[] } {
  const calls: FetchCall[] = [];
  mock.mockImplementation((input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const method = (
      init?.method ?? (input instanceof Request ? input.method : 'GET')
    ).toUpperCase();
    const call: FetchCall = { url, path: new URL(url, 'http://localhost').pathname, method, init };
    calls.push(call);
    const route = routes.find(([match]) => matches(match, call));
    const reply = route ? replyTo(call, route[1]) : fallback(call);
    return Promise.resolve(reply instanceof Response ? reply : jsonResponse(reply));
  });
  return { calls };
}

export { mockFetch };
