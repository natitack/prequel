import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * happy-dom and jest-dom, `forks` on CI and `vmThreads` locally, matching the repo baseline.
 */
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['./test/setup.ts'],
    // VITEST_POOL overrides the pool, since a self-hosted WSL2 runner sets CI=true.
    // `forks` is slower on the 9p workspace, but both pools pass.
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
      exclude: ['**/*.test.{ts,tsx}', '**/*.d.ts', 'src/**/index.ts'],
      thresholds: {
        statements: 85,
        branches: 80,
        functions: 85,
        lines: 85,
      },
    },
  },
});
