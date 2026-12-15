import { devices } from '@playwright/test';
import { defineSuiteConfig } from '@workers/spa-e2e';

/** Route-mocked E2E over the built SPA, served with the `_headers` CSP production sends. */
const PORT = 8811 + Number(process.env.DEV_PORT_OFFSET ?? 0);
const BASE_URL = process.env.NOTES_APP_URL ?? `http://localhost:${PORT}`;

export default defineSuiteConfig({
  dir: import.meta.dirname,
  baseURL: BASE_URL,
  use: { cspEnforce: true },
  projects: [
    {
      name: 'mobile',
      use: { ...devices['Desktop Chrome'], viewport: { width: 375, height: 812 } },
    },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } },
    },
  ],
  webServer: {
    command: 'pnpm run preview:built',
    url: `${BASE_URL}/manifest.webmanifest`,
    timeout: 180_000,
  },
});
