import { defineReactVitestConfig } from '@workers/client-config/vitest';

// Starter thresholds for a fresh shell (App + LoginForm + auth-client are the
// only covered modules). TODO: raise these as the app grows.
export default defineReactVitestConfig({
  root: __dirname,
  thresholds: { statements: 80, branches: 70, functions: 80, lines: 80 },
});
