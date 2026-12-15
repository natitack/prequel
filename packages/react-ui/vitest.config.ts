import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * `vmThreads` locally for WSL2 spawn timeouts; `forks` in CI, which isolates modules per file.
 * Timeouts are 15s with 2 retries, since the defaults are too tight beside Playwright.
 */
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['./test/setup.ts'],
    pool: process.env.VITEST_POOL || (process.env.CI ? 'forks' : 'vmThreads'),
    // One ~300 MiB fork per core otherwise: scripts/ci/__tests__/vitest-fork-cap.test.mjs
    maxWorkers: process.env.CI ? 4 : undefined,
    testTimeout: 15000,
    hookTimeout: 15000,
    include: ['test/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'istanbul',
      reporter: ['text', 'json', 'html'],
      reportsDirectory: './coverage',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['**/*.test.{ts,tsx}', '**/*.d.ts', 'src/test-setup.ts'],
      // Thresholds sit 5 points under the coverage measured at extraction.
      thresholds: {
        statements: 88,
        branches: 82,
        functions: 92,
        lines: 89,
      },
    },
  },
});
