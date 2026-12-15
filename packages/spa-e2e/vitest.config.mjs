import { defineConfig } from 'vitest/config';

/**
 * The kit's pure logic and its runner loop against a fake browser — no
 * Chromium. Pool choice as in packages/client-runtime/vitest.config.ts.
 */
export default defineConfig({
  test: {
    environment: 'node',
    pool: process.env.VITEST_POOL || (process.env.CI ? 'forks' : 'vmThreads'),
    maxWorkers: process.env.CI ? 4 : undefined,
    include: ['test/**/*.test.mjs'],
  },
});
