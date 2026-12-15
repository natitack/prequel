import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    pool: process.env.CI ? 'forks' : 'vmThreads',
    // Each fork is about 300 MB, so CI caps the workers; `vitest-fork-cap.test.mjs` checks the cap.
    maxWorkers: process.env.CI ? 4 : undefined,
    testTimeout: 15000,
    hookTimeout: 15000,
    include: ['test/**/*.test.ts'],
    coverage: {
      provider: 'istanbul',
      reporter: ['text', 'json'],
      include: ['src/**/*.ts'],
      // `runtime.ts` and `overlay.ts` are template strings that istanbul counts as covered on load;
      // the tests assert their content.
      thresholds: { statements: 90, branches: 80, functions: 90, lines: 90 },
    },
  },
});
