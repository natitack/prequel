import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';
import { dirname, resolve } from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { scaledHookBudget } from './src/test-helpers/fs-scaled-budget';

// Mirrors dev-start.sh's detection and never throws, so a host without util-linux still collects.
// Lives here, not in the module: its tests run in workerd, which stubs child_process.
function detectFsType(repoRoot: string): string {
  try {
    return (
      execSync(`findmnt -no FSTYPE -T "${repoRoot}"`, { encoding: 'utf8' }).trim() ||
      execSync(`stat -f -c %T "${repoRoot}"`, { encoding: 'utf8' }).trim() ||
      'unknown'
    );
  } catch {
    return 'unknown';
  }
}

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const HOOK_BUDGET = scaledHookBudget(detectFsType(repoRoot));

// =============================================================================

// Downstream fakes, run in Node inside serviceBindings; workerd tests must not import them.
import { NOTES_WORKER } from './test/fakes/notes-worker';

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.toml' },
      miniflare: {
        kvNamespaces: ['PREFERENCES_KV', 'CONTROL_KV', 'RATE_LIMIT_KV'],
        // One auth D1 per realm (database-per-realm identity isolation).
        d1Databases: ['AUTH_DB_NOTES'],
        bindings: {
          WORKER_ID: 'api-gateway-worker',
          // A JSON string, since miniflare bindings are scalars; the test parses it.
          WARM_UP_BUDGET: JSON.stringify(HOOK_BUDGET),
          GATEWAY_SECRET: 'test-gateway-secret',
          DEBUG_AUTH_TOKEN: 'test-debug-token',
          ENVIRONMENT: 'local',
          // Email is a `send_email` binding; this pool's miniflare sends nothing, so tests fake it.
          EMAIL_FROM: 'test@example.com',
          E2E_TEST_SECRET: 'test-e2e-secret',
          NOTES_OWNER_EMAILS: 'owner@example.com',
        },
        serviceBindings: {
          NOTES_WORKER(request: Request): Promise<Response> {
            return NOTES_WORKER(request);
          },
        },
      },
    }),
  ],
  test: {
    // Run tests sequentially to prevent D1 storage conflicts between test files
    maxWorkers: 1,
    testTimeout: 15000,
    hookTimeout: 15000,
    setupFiles: ['./test/setup.ts'],
    coverage: {
      provider: 'istanbul',
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.ts'],
      exclude: ['**/*.test.ts', '**/*.d.ts'],
      thresholds: {
        statements: 86,
        branches: 81,
        functions: 89,
        lines: 86,
      },
    },
  },
});
