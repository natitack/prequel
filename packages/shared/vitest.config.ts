import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    testTimeout: 10000,
    hookTimeout: 10000,
    globals: true,
    environment: 'node',
    exclude: ['**/node_modules/**', '**/dist/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'dist/**',
        '**/*.test.ts',
        '**/*.d.ts',
        'src/index.ts',
        'src/types/**',
        'src/utils/test-helpers.ts', // Test utilities
        'src/utils/cache.ts',
      ],
      thresholds: {
        statements: 75,
        branches: 80,
        functions: 89,
        lines: 75,
      },
    },
  },
});
