import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { jsonResponse } from '@workers/react-ui/test-setup';
import { useConfig, useFlags, useFlag, resetAppConfigCache } from '../src/config/use-config.js';

function mockFetchOnce(body: unknown, status = 200): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(jsonResponse(body, status)))
  );
}

describe('useConfig / useFlags / useFlag', () => {
  beforeEach(() => {
    resetAppConfigCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('loads the config and exposes the flags map', async () => {
    mockFetchOnce({ webAnalyticsToken: 'tok', flags: { 'billing.enabled': true } });
    const { result } = renderHook(() => useConfig());

    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBeNull();
    expect(result.current.data).toEqual({
      webAnalyticsToken: 'tok',
      flags: { 'billing.enabled': true },
    });
  });

  it('defaults missing fields (token null, flags empty)', async () => {
    mockFetchOnce({});
    const { result } = renderHook(() => useConfig());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toEqual({ webAnalyticsToken: null, flags: {} });
  });

  it('single-flights the fetch across multiple hooks in a page load', async () => {
    const fetchSpy = vi.fn(() =>
      Promise.resolve(jsonResponse({ webAnalyticsToken: null, flags: {} }))
    );
    vi.stubGlobal('fetch', fetchSpy);

    const a = renderHook(() => useConfig());
    const b = renderHook(() => useConfig());
    await waitFor(() => expect(a.result.current.loading).toBe(false));
    await waitFor(() => expect(b.result.current.loading).toBe(false));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('fails soft when the request is not ok (error set, data null)', async () => {
    mockFetchOnce({}, 503);
    const { result } = renderHook(() => useConfig());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toBeNull();
    expect(result.current.error).toBeInstanceOf(Error);
    expect(result.current.error?.message).toMatch(/503/);
  });

  it('useFlags returns the flag map and useFlag reads a single flag (false when absent/off)', async () => {
    mockFetchOnce({
      webAnalyticsToken: null,
      flags: { 'billing.enabled': true, 'billing.checkout': false },
    });
    const flags = renderHook(() => useFlags());
    await waitFor(() => expect(Object.keys(flags.result.current).length).toBeGreaterThan(0));
    expect(flags.result.current).toEqual({
      'billing.enabled': true,
      'billing.checkout': false,
    });

    resetAppConfigCache();
    mockFetchOnce({ webAnalyticsToken: null, flags: { 'billing.enabled': true } });
    const on = renderHook(() => useFlag('billing.enabled'));
    await waitFor(() => expect(on.result.current).toBe(true));

    const missing = renderHook(() => useFlag('does.not.exist'));
    expect(missing.result.current).toBe(false);
  });
});
