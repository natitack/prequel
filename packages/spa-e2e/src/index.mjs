/**
 * @workers/spa-e2e: route-mocked Playwright screenshot and better-auth mock kit for the SPA apps.
 * The modules are listed in their own files; see README.md.
 */

export { installAuthMocks, buildSession } from './auth-mocks.mjs';
export {
  runScreenshots,
  VIEWPORTS,
  parseScreenshotArgs,
  defaultOut,
  openBrowser,
  recycling,
} from './screenshot-runner.mjs';
export {
  createShotReport,
  commonProblems,
  findCommonProblems,
  expectedScreenshots,
  findMissingScreenshots,
  findDuplicateOrBlankScreenshots,
  screenshotName,
  MIN_SCREENSHOT_BYTES,
} from './screenshot-checks.mjs';
export { collectCspViolations, enforceCspForTest } from './csp.mjs';
export { test, expect, CSP_REPORT_ONLY, TOUCH } from './fixtures.mjs';
export { defineSuiteConfig, BDD_DEFAULTS } from './config.mjs';
export { centreOf, touchDrag, touchHold } from './gestures.mjs';
export { fulfillJson } from './fulfill.mjs';
