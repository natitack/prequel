import { devices } from '@playwright/test';
import { defineSuiteConfig } from '@workers/spa-e2e';

/**
 * The full-stack journey, nothing mocked: it drives the stack `pnpm run dev` has up, through the
 * front door. On dev slot N, set `NOTES_STACK_URL=http://notes.sN.localhost:1910`.
 */
export default defineSuiteConfig({
  dir: import.meta.dirname,
  baseURL: process.env.NOTES_STACK_URL ?? 'http://notes.localhost:1910',
  features: 'e2e/stack/features/**/*.feature',
  steps: 'e2e/stack/steps/**/*.ts',
  outputDir: 'e2e/.features-gen-stack',
  // One at a time: scenarios read the sign-in email from one shared log.
  workers: 1,
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'] } }],
});
