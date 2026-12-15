import { defineConfig } from 'vitest/config';

// The `scripts/` workspace suite: every oracle, generator and dev script is proved here.
export default defineConfig({
  test: {
    // Outside `__tests__/`, so `include` does not collect it: it is a guard, not a suite.
    setupFiles: ['./vitest-setup-git-env.mjs'],
    include: ['**/__tests__/*.test.mjs'],
    exclude: ['**/node_modules/**'],
    pool: 'forks',
    // Capped in CI, where each fork is large: scripts/ci/__tests__/vitest-fork-cap.test.mjs
    maxWorkers: process.env.CI ? 4 : undefined,
    // Spawns and hooks here run past vitest's 5 s and 10 s defaults on the 9p devcontainer mount.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    coverage: {
      provider: 'custom',
      customProviderModule: './lib/vitest-child-coverage.mjs',
      autoAttachSubprocess: true,
      reporter: ['text-summary'],
      exclude: ['**/__tests__/**', 'vitest-setup-git-env.mjs', 'vitest.config.mjs'],
      thresholds: { statements: 68, branches: 61, functions: 74, lines: 69 },
    },
  },
});
