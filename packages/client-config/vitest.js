/** Shared Vitest config factory for the single-audience SPA React suites. */
import process from 'node:process';
import { defineConfig, mergeConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

/** `vmThreads` locally, `forks` on CI: `vmThreads` shares module state across files in a worker. */
// `vmThreads` on CI broke 16 React-suite files; re-run that suite several times before flipping.
const POOL = process.env.VITEST_POOL || (process.env.CI ? 'forks' : 'vmThreads');

/**
 * @typedef {object} ReactVitestOptions
 * @property {string} root - The worker dir (`__dirname`); roots the `@` → `./src` alias.
 * @property {{statements:number,branches:number,functions:number,lines:number}} thresholds - Coverage gate.
 * @property {string[]} [setupFiles] - Defaults to `['./test/setup-react.ts']`.
 * @property {string[]} [include] - Test globs. Defaults to `['test/**\/*.test.{ts,tsx}']`.
 * @property {string[]} [exclude] - Test excludes; defaults to the worker and node_modules ones.
 * @property {string[]} [coverageExclude] - Coverage excludes. Defaults to the SPA standard.
 * @property {import('vitest/config').UserConfig} [extend] - Per-app escape hatch, merged last.
 */

/** @param {ReactVitestOptions} options */
export function defineReactVitestConfig(options) {
  const {
    root,
    thresholds,
    setupFiles = ['./test/setup-react.ts'],
    include = ['test/**/*.test.{ts,tsx}'],
    exclude = ['test/proxy.test.ts', '**/node_modules/**'],
    coverageExclude = ['**/*.test.{ts,tsx}', '**/*.d.ts', 'src/main.tsx'],
    extend,
  } = options;

  const config = defineConfig({
    plugins: [react()],
    resolve: { alias: { '@': resolve(root, './src') } },
    test: {
      environment: 'happy-dom',
      globals: true,
      pool: POOL,
      // One ~300 MiB fork per core otherwise: scripts/ci/__tests__/vitest-fork-cap.test.mjs
      maxWorkers: process.env.CI ? 4 : undefined,
      testTimeout: 15000,
      hookTimeout: 15000,
      setupFiles,
      include,
      exclude,
      coverage: {
        provider: 'istanbul',
        reporter: ['text', 'json', 'html'],
        reportsDirectory: './coverage-react',
        include: ['src/**/*.{ts,tsx}'],
        exclude: coverageExclude,
        thresholds,
      },
    },
  });

  return extend ? mergeConfig(config, extend) : config;
}
