/** `defineSuiteConfig`: what every suite shares, on CI and locally, and what a suite overrides. */
import { defineBddConfig } from 'playwright-bdd';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BDD_DEFAULTS, defineSuiteConfig } from '../src/config.mjs';
import { fulfillJson } from '../src/fulfill.mjs';

// The real one resolves paths from the Playwright config's directory and records them in the env.
vi.mock('playwright-bdd', () => ({
  defineBddConfig: vi.fn((/** @type {{ outputDir: string }} */ bdd) => `/suite/${bdd.outputDir}`),
}));

const SERVER = { command: 'npm run dev:vite', url: 'http://localhost:5175' };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.mocked(defineBddConfig).mockClear();
});

describe('defineSuiteConfig', () => {
  it('on CI: retries, one worker, the CI reporters and the fail-fast budget', () => {
    vi.stubEnv('CI', '1');
    const config = defineSuiteConfig({ baseURL: SERVER.url, webServer: SERVER });
    expect(config).toMatchObject({
      forbidOnly: true,
      retries: 2,
      workers: 1,
      maxFailures: 10,
      globalTimeout: 8 * 60 * 1000,
      use: { baseURL: SERVER.url, trace: 'on-first-retry' },
    });
    expect(config.webServer).toEqual([
      { ...SERVER, reuseExistingServer: false, timeout: 120_000, stdout: 'ignore', stderr: 'pipe' },
    ]);
  });

  it('locally: no retries, the default worker count, a reused server and no global timeout', () => {
    vi.stubEnv('CI', '');
    const config = defineSuiteConfig({ webServer: [SERVER, { ...SERVER, timeout: 180_000 }] });
    expect(config).toMatchObject({ forbidOnly: false, retries: 0, workers: undefined });
    expect(config).not.toHaveProperty('globalTimeout');
    expect(config.webServer).toMatchObject([
      { reuseExistingServer: true, timeout: 120_000 },
      { reuseExistingServer: true, timeout: 180_000 },
    ]);
  });

  it('runs Gherkin: the specs bddgen writes from e2e/features are the test directory', () => {
    const config = defineSuiteConfig({ dir: '/w/site', webServer: SERVER });
    expect(config.testDir).toBe('/suite//w/site/e2e/.features-gen');
    expect(config).not.toHaveProperty('testMatch');
    expect(defineBddConfig).toHaveBeenCalledWith({
      features: '/w/site/e2e/features/**/*.feature',
      steps: '/w/site/e2e/steps/**/*.ts',
      outputDir: '/w/site/e2e/.features-gen',
      featuresRoot: '/w/site/e2e',
      missingSteps: 'fail-on-gen',
    });
    expect(BDD_DEFAULTS.features).toBe('e2e/features/**/*.feature');
  });

  it('takes a second suite’s own Gherkin and output, and a stack that is already up', () => {
    vi.stubEnv('CI', '1');
    const config = defineSuiteConfig({
      dir: '/w/app',
      features: 'e2e/fullstack/features/**/*.feature',
      steps: 'e2e/fullstack/steps/**/*.ts',
      outputDir: 'e2e/.features-gen-fullstack',
      maxFailures: 3,
    });
    expect(config.testDir).toBe('/suite//w/app/e2e/.features-gen-fullstack');
    expect(defineBddConfig).toHaveBeenCalledWith(
      expect.objectContaining({ steps: '/w/app/e2e/fullstack/steps/**/*.ts' })
    );
    expect(config).not.toHaveProperty('webServer');
    expect(config.maxFailures).toBe(3);
  });

  it('takes a suite’s own timeouts, worker count, use and projects', () => {
    vi.stubEnv('CI', '1');
    const projects = [{ name: 'desktop' }];
    const config = defineSuiteConfig({
      webServer: SERVER,
      timeout: 45_000,
      expectTimeout: 15_000,
      ciWorkers: 2,
      globalTimeoutMin: 10,
      use: { trace: 'retain-on-failure' },
      projects,
    });
    expect(config).toMatchObject({
      timeout: 45_000,
      expect: { timeout: 15_000 },
      workers: 2,
      globalTimeout: 10 * 60 * 1000,
      use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
      projects,
    });
  });
});

describe('fulfillJson', () => {
  it('answers with the body as JSON, 200 unless told otherwise', async () => {
    const fulfill = vi.fn().mockResolvedValue(undefined);
    await fulfillJson({ fulfill }, { ok: true });
    await fulfillJson({ fulfill }, { error: 'nope' }, 404);
    expect(fulfill.mock.calls).toEqual([
      [{ status: 200, contentType: 'application/json', body: '{"ok":true}' }],
      [{ status: 404, contentType: 'application/json', body: '{"error":"nope"}' }],
    ]);
  });
});
