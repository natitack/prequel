import { cleanup } from '@testing-library/react';
import { installBrowserMocks } from '@workers/react-ui/test-setup';
import { afterEach, vi, type Mock } from 'vitest';
import { resetUseSessionMock, type MockSessionState } from './session.js';

export interface SpaTestSetupOptions<TData> {
  /** The suite's `useSession` mock, put back to signed-out after each test. */
  useSession?: Mock<() => MockSessionState<TData>>;
}

/** The shared React-suite setup after a `vi.mock` of the auth client. Returns the `fetch` mock. */
export function installSpaTestSetup<TData>({
  useSession,
}: SpaTestSetupOptions<TData> = {}): ReturnType<typeof installBrowserMocks> {
  const mockFetch = installBrowserMocks();
  afterEach(() => {
    cleanup();
    vi.clearAllTimers();
    if (useSession) resetUseSessionMock(useSession);
    mockFetch.mockReset();
  });
  return mockFetch;
}
