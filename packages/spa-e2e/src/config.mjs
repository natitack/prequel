/**
 * The Playwright settings every browser suite shares; a config passes only what is its own. Every
 * suite is Gherkin: `bddgen` turns `features` into specs under `outputDir`, which is the `testDir`.
 */
import path from 'node:path';
import process from 'node:process';
import { defineConfig } from '@playwright/test';
import { defineBddConfig } from 'playwright-bdd';

/** Where a suite keeps its Gherkin, relative to its config; `e2e/` is test-only to every tool. */
export const BDD_DEFAULTS = Object.freeze({
  features: 'e2e/features/**/*.feature',
  steps: 'e2e/steps/**/*.ts',
  outputDir: 'e2e/.features-gen',
});

/**
 * @typedef {import('@playwright/test').PlaywrightTestConfig['webServer']} WebServer
 * @typedef {object} SuiteOptions
 * @property {string} [dir] - The config's own directory, `import.meta.dirname`: the Gherkin paths
 *   resolve from it, so a tool loading the config from elsewhere (knip) finds them.
 * @property {string} [baseURL]
 * @property {WebServer} [webServer] - Reused locally, started fresh on CI, its stdout ignored.
 *   None for a suite that runs against a stack already up.
 * @property {string} [features] - Defaults to `e2e/features/**\/*.feature`.
 * @property {string} [steps] - The `@Fixture` page objects; defaults to `e2e/steps/**\/*.ts`.
 * @property {string} [outputDir] - The generated specs; two configs in one worker need two.
 * @property {number} [timeout] - Per scenario, in ms. Defaults to 30 s.
 * @property {number} [expectTimeout] - Defaults to 10 s.
 * @property {number} [ciWorkers] - Defaults to 1: the CI lane sizes its memory for one browser.
 * @property {number} [globalTimeoutMin] - CI only. The job timeout is sized over these, summed.
 * @property {number} [maxFailures] - CI only. Defaults to 10.
 * @property {import('@playwright/test').PlaywrightTestConfig<CspOption>['use']} [use]
 * @typedef {{ cspEnforce?: boolean }} CspOption
 */

/**
 * @param {SuiteOptions & Omit<import('@playwright/test').PlaywrightTestConfig<CspOption>, 'webServer' | 'use' | 'testDir' | 'testMatch'>} options
 */
export function defineSuiteConfig({
  dir = process.cwd(),
  baseURL,
  webServer,
  features = BDD_DEFAULTS.features,
  steps = BDD_DEFAULTS.steps,
  outputDir = BDD_DEFAULTS.outputDir,
  timeout = 30_000,
  expectTimeout = 10_000,
  ciWorkers = 1,
  globalTimeoutMin = 8,
  maxFailures = 10,
  use = {},
  ...rest
}) {
  const ci = !!process.env.CI;
  const at = (/** @type {string} */ rel) => path.resolve(dir, rel);
  const testDir = defineBddConfig({
    features: at(features),
    steps: at(steps),
    outputDir: at(outputDir),
    featuresRoot: at('e2e'),
    missingSteps: 'fail-on-gen',
  });
  const servers = (Array.isArray(webServer) ? webServer : webServer ? [webServer] : []).map(
    (server) => ({
      reuseExistingServer: !ci,
      timeout: 120_000,
      stdout: /** @type {const} */ ('ignore'),
      stderr: /** @type {const} */ ('pipe'),
      ...server,
    })
  );
  return defineConfig({
    testDir,
    fullyParallel: true,
    forbidOnly: ci,
    retries: ci ? 2 : 0,
    workers: ci ? ciWorkers : undefined,
    reporter: ci ? [['github'], ['html', { open: 'never' }]] : [['list']],
    // Fails fast; unlike a job timeout, `globalTimeout` still writes the report.
    ...(ci ? { maxFailures, globalTimeout: globalTimeoutMin * 60 * 1000 } : {}),
    timeout,
    expect: { timeout: expectTimeout },
    use: { baseURL, trace: 'on-first-retry', screenshot: 'only-on-failure', ...use },
    ...(servers.length > 0 ? { webServer: servers } : {}),
    ...rest,
  });
}
