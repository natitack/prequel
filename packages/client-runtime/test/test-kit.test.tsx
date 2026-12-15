/**
 * The test kit, used the way an app's `test/setup-react.ts` and render helpers
 * use it — including the `vi.mock` of an app-relative auth client, which is the
 * one line the kit cannot own.
 */
import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ToastProvider } from '@workers/react-ui';
import { THEME_PRESETS, useTheme, type ThemeState } from '@workers/react-ui/theme';
import { jsonResponse } from '@workers/react-ui/test-setup';
import {
  createAuthClientMock,
  createTestQueryClient,
  createUseSessionMock,
  installSpaTestSetup,
  renderHookWithProviders,
  renderWithProviders,
  resetUseSessionMock,
  sessionPending,
  signedIn,
  signedOut,
} from '../src/test-kit/index.js';

const mockUseSession = createUseSessionMock();

vi.mock('./fixtures/auth-client.js', () => ({
  authClient: createAuthClientMock(),
  useSession: mockUseSession,
}));

const mockFetch = installSpaTestSetup({ useSession: mockUseSession });

// Imported after the mock, as an app's components are: a static import here
// would run the factory before `mockUseSession` exists.
const { authClient, useSession } = await import('./fixtures/auth-client.js');

const DEFAULT_STATE: ThemeState = {
  mode: 'dark',
  primaryHue: THEME_PRESETS[0].primaryHue,
  lightness: THEME_PRESETS[0].lightness,
  chroma: THEME_PRESETS[0].chroma,
  harmony: 'tetradic',
  secondarySource: 'harmony',
  secondaryHue: null,
  secondaryLightness: null,
  secondaryChroma: null,
  secondaryLock: true,
  radius: 0.5,
  fontSans: 'plex',
  iconSet: 'lucide',
  preset: null,
};
const theme = {
  adapter: { storageKey: 'test-kit:theme', load: () => DEFAULT_STATE, save: () => {} },
  defaultState: DEFAULT_STATE,
};

describe('session and auth-client mocks', () => {
  it('replace an app-relative auth client through vi.mock', async () => {
    expect(useSession()).toEqual({ data: null, isPending: false, error: null });
    await expect(authClient.signOut()).resolves.toEqual({});
  });

  it('answer what a test sets, and signed-out again after a reset', () => {
    signedIn(mockUseSession);
    expect(useSession()).toEqual({
      data: { user: { id: 'u1', email: 'owner@example.com' } },
      isPending: false,
      error: null,
    });

    resetUseSessionMock(mockUseSession);
    expect(mockUseSession()).toEqual({ data: null, isPending: false, error: null });
  });

  it('sign in as a given user, sign out, and wait on a pending session', () => {
    const lifter = { user: { id: 'u2', email: 'lifter@example.com' }, session: { id: 's2' } };
    signedIn(mockUseSession, lifter);
    expect(useSession().data).toEqual(lifter);

    sessionPending(mockUseSession);
    expect(useSession()).toEqual({ data: null, isPending: true, error: null });

    signedOut(mockUseSession);
    expect(useSession()).toEqual({ data: null, isPending: false, error: null });
  });

  it('take a narrower session shape, and leave the passkey surface out on request', () => {
    const narrow = createUseSessionMock<{ user: { email: string } }>();
    narrow.mockReturnValue({ data: { user: { email: 'a@b.c' } }, isPending: true, error: null });
    expect(narrow().isPending).toBe(true);

    expect(createAuthClientMock()).toHaveProperty('passkey.listUserPasskeys');
    expect(createAuthClientMock({ passkeys: false })).not.toHaveProperty('passkey');
    expect(createAuthClientMock({ passkeys: false })).toHaveProperty('signIn.magicLink');
  });
});

describe('installSpaTestSetup', () => {
  it('installs the fetch mock and leaves a session for the next test to lose', async () => {
    expect(globalThis.fetch).toBe(mockFetch);
    mockFetch.mockResolvedValue(jsonResponse({ ok: true }));
    await expect(fetch('/x').then((r) => r.json())).resolves.toEqual({ ok: true });
    sessionPending(mockUseSession);
    renderWithProviders(<p>left mounted</p>);
  });

  it('has unmounted, reset the session and reset fetch after the test before', () => {
    expect(screen.queryByText('left mounted')).not.toBeInTheDocument();
    expect(mockUseSession()).toEqual({ data: null, isPending: false, error: null });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockFetch.getMockImplementation()).toBeUndefined();
  });

  it('needs no session mock', () => {
    expect(installSpaTestSetup()).toBe(mockFetch);
  });
});

describe('renderWithProviders', () => {
  function Probe() {
    const client = useQueryClient();
    const { data, isError } = useQuery({
      queryKey: ['probe'],
      queryFn: () => Promise.reject(new Error('down')),
    });
    return (
      <p>
        {isError ? 'failed' : 'loading'} {String(data)} retry:
        {String(client.getDefaultOptions().queries?.retry)}
      </p>
    );
  }

  it('gives each render its own client, with retries off', async () => {
    const first = renderWithProviders(<Probe />);
    // No retry: the failure is on screen after one attempt.
    expect(await screen.findByText(/failed undefined retry:false/)).toBeInTheDocument();
    const second = renderWithProviders(<p>again</p>);
    expect(second.queryClient).not.toBe(first.queryClient);
  });

  it('uses the client a test passes', () => {
    const queryClient = createTestQueryClient();
    expect(renderWithProviders(<p>x</p>, { queryClient }).queryClient).toBe(queryClient);
  });

  it('builds a client whose defaults a test can replace', () => {
    const retry = (count: number) => count < 1;
    const queries = createTestQueryClient({ queries: { retry } }).getDefaultOptions().queries;
    expect(queries).toMatchObject({ retry, gcTime: 0, staleTime: 0 });
  });

  it('mounts the theme provider only when given a theme, and further providers inside it', () => {
    function Mode() {
      return <p>mode {useTheme().mode}</p>;
    }
    renderWithProviders(<Mode />, { theme, wrapper: ToastProvider });
    expect(screen.getByText('mode dark')).toBeInTheDocument();

    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderWithProviders(<Mode />)).toThrow();
    quiet.mockRestore();
  });
});

describe('renderHookWithProviders', () => {
  it('runs a hook under its own query client and the theme given', () => {
    const { result, queryClient } = renderHookWithProviders(
      () => [useQueryClient(), useTheme().mode] as const,
      { theme }
    );
    expect(result.current).toEqual([queryClient, 'dark']);
  });

  it('passes props through to the hook', () => {
    const { result, rerender } = renderHookWithProviders(({ n }: { n: number }) => n * 2, {
      initialProps: { n: 1 },
    });
    expect(result.current).toBe(2);
    rerender({ n: 4 });
    expect(result.current).toBe(8);
  });
});
