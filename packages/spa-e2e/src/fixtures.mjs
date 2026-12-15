/**
 * playwright-bdd's `test`, failing a scenario that saw a CSP violation; enforced under `cspEnforce`
 * unless tagged `@csp-report-only`. Set up before any step, so it sits under a `Given`'s mocks.
 * A scenario tagged `@touch` gets a touch screen, which is fixed when its context is made.
 */
import { expect } from '@playwright/test';
import { test as base } from 'playwright-bdd';
import { collectCspViolations, enforceCspForTest } from './csp.mjs';

export const CSP_REPORT_ONLY = '@csp-report-only';
export const TOUCH = '@touch';

/**
 * @typedef {ReturnType<typeof collectCspViolations>} CspCollector
 * @typedef {{ csp: CspCollector, cspEnforce: boolean }} CspFixtures
 */

/**
 * @type {import('@playwright/test').TestType<
 *   import('@playwright/test').PlaywrightTestArgs &
 *     import('@playwright/test').PlaywrightTestOptions &
 *     import('playwright-bdd').BddTestFixtures &
 *     CspFixtures,
 *   import('@playwright/test').PlaywrightWorkerArgs &
 *     import('@playwright/test').PlaywrightWorkerOptions &
 *     import('playwright-bdd').BddWorkerFixtures
 * >}
 */
export const test = base.extend({
  hasTouch: async ({ hasTouch, $tags }, use) => use(hasTouch || $tags.includes(TOUCH)),
  // Report-only over-reports Zod's eval probe, so enforcing is the honest check.
  cspEnforce: [process.env.CSP_ENFORCE === '1', { option: true }],
  csp: [
    async ({ page, cspEnforce, $tags }, use) => {
      const csp = collectCspViolations(page);
      await csp.ready;
      if (cspEnforce && !$tags.includes(CSP_REPORT_ONLY)) await enforceCspForTest(page);
      await use(csp);
      expect(csp.violations(), csp.describe()).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
