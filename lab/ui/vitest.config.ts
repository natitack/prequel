import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/** The lab's browser-free suite: corpus integrity only; geometry is checked in `audit.mjs`. */
export default defineConfig({
  plugins: [react()],
  test: {
    // Node, not happy-dom: nothing here renders, so a DOM is pure overhead.
    environment: 'node',
    include: ['test/**/*.test.{ts,tsx}'],
    // `forks` workers time out on this WSL2 devcontainer, so local runs use `vmThreads`.
    pool: process.env.VITEST_POOL || (process.env.CI ? 'forks' : 'vmThreads'),
    maxWorkers: process.env.CI ? 4 : undefined,
    testTimeout: 20000,
    hookTimeout: 300000,
    // Cached by its own text, not the screens its glob matches, the registry would miss a new one.
    fsModuleCache: false,
  },
});
