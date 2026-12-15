#!/usr/bin/env node
/**
 * Design screenshots of Notes into e2e/.screenshots/, against `pnpm run dev:vite` with auth
 * mocked in the browser, so no backend runs. Only `/api/auth/**` is mocked: a surface that reads
 * other data needs a fixture its Zod schema accepts, or it photographs an error state.
 */
import {
  runScreenshots,
  installAuthMocks,
  buildSession,
  parseScreenshotArgs,
  defaultOut,
} from '@workers/spa-e2e';

const args = parseScreenshotArgs(process.argv.slice(2), {
  base: 'http://localhost:5179',
  out: defaultOut(import.meta.url),
});

const written = await runScreenshots({
  ...args,
  surfaces: [{ name: 'home', path: '/' }],
  // `runScreenshots` calls this unconditionally, so it throws without one.
  installMocks: (page) => installAuthMocks(page, { session: buildSession() }),
});

if (written.length === 0) {
  console.error('[shots] no screenshots were written — every surface failed.');
  process.exit(1);
}
