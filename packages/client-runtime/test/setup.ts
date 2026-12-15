/**
 * React test setup for @workers/client-runtime: happy-dom, jest-dom matchers, RTL cleanup and the
 * shared DOM mocks. No global fetch mock: config-hook tests own it.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { installDomMocks } from '@workers/react-ui/test-setup';
import { afterEach, vi } from 'vitest';

installDomMocks();
afterEach(() => {
  cleanup();
  vi.clearAllTimers();
});
