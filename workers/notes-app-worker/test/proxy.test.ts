/** The proxy and SPA fallback, in workerd, against the gateway mock in vitest.config.ts. */
import { exports } from 'cloudflare:workers';
import { describeSpaProxy } from '@workers/spa-host/testing';

describeSpaProxy({
  product: 'notes',
  fetch: (url, init) => exports.default.fetch(url, init),
  port: 8811,
  cookie: '__Secure-notes.session_token',
  spaMarker: 'NOTES SPA',
});
