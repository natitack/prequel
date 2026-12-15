/**
 * jest-dom matchers and the shared SPA setup from `@workers/client-runtime/test-kit`. The auth
 * client is created at module scope, so its `vi.mock` lives here, relative to this file, and a
 * test drives `useSession` through the exported mock.
 */
import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';
import {
  createAuthClientMock,
  createUseSessionMock,
  installSpaTestSetup,
} from '@workers/client-runtime/test-kit';

const mockUseSession = createUseSessionMock();

vi.mock('../src/lib/auth-client', () => ({
  authClient: createAuthClientMock(),
  useSession: mockUseSession,
}));

const mockFetch = installSpaTestSetup({ useSession: mockUseSession });

export { mockFetch, mockUseSession };
