/**
 * Shared Vite config factory for the client workers. Each `vite.config.ts` names only its ports.
 * Plain `.js` so Node can require it directly, and JSDoc gives callers the types.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, mergeConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { uiInspector } from '@workers/ui-inspector';

const DEFAULT_VITE_PORT = 5173;

/**
 * Serves the generated `public/_headers` from the dev server, so `pnpm dev` runs the production
 * CSP. With no policy, the violation collector passes vacuously.
 *
 * @param {string} root - the app directory (its `public/_headers` is read)
 * @returns {Record<string, string>} headers for `server.headers`
 */
export function devHeadersFromGeneratedFile(root) {
  /** @type {Record<string, string>} */
  const headers = {};
  let text;
  try {
    text = readFileSync(join(root, 'public', '_headers'), 'utf8');
  } catch {
    return headers;
  }

  let inGlobalBlock = false;
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    if (!line.startsWith(' ') && !line.startsWith('\t')) {
      inGlobalBlock = line.trim() === '/*';
      continue;
    }
    if (!inGlobalBlock) continue;
    const separator = line.indexOf(':');
    if (separator === -1) continue;
    headers[line.slice(0, separator).trim()] = line.slice(separator + 1).trim();
  }

  // Widens only script-src: dev needs an inline preamble and eval(), production needs neither.
  const csp = headers['Content-Security-Policy-Report-Only'] ?? headers['Content-Security-Policy'];
  if (csp) {
    const widened = csp.replace(
      /(^|;\s*)script-src ([^;]*)/,
      "$1script-src $2 'unsafe-inline' 'unsafe-eval'"
    );
    if ('Content-Security-Policy-Report-Only' in headers) {
      headers['Content-Security-Policy-Report-Only'] = widened;
    } else {
      headers['Content-Security-Policy'] = widened;
    }
  }

  return headers;
}

export function devPortOffset() {
  const n = Number(process.env.DEV_PORT_OFFSET);
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

const shiftPort = (base, offset) => (base ? base + offset : base);

/** `<id>-vite[.s<n>].localhost[:port]`: this dev server behind the front door. */
const VITE_FRONT_DOOR_HOST = /^([a-z0-9-]+)-vite((?:\.s[1-9]\d*)?\.localhost(?::\d+)?)$/;

/**
 * The front-door host for a dev-server host, without `-vite`; undefined for any other host.
 * @param {string | undefined} host
 */
function workerHostFor(host) {
  const match = VITE_FRONT_DOOR_HOST.exec((host ?? '').toLowerCase());
  return match ? `${match[1]}${match[2]}` : undefined;
}

/**
 * @typedef {object} ClientViteOptions
 * @property {string} root - The client worker dir (`import.meta.dirname`); roots the `@` alias.
 * @property {number} [port] - Vite dev-server port (omit for Vite's default).
 * @property {number} apiProxyPort - Local worker port the dev server proxies `/api` to.
 * @property {import('vite').UserConfig} [extend] - Per-client escape hatch, merged last.
 */

/**
 * Builds the standard client Vite config: React, Tailwind v4, `@` to `src`, hashed chunks.
 * @param {ClientViteOptions} opts
 * @returns {import('vite').UserConfig}
 */
export function defineClientViteConfig(opts) {
  /** @type {import('vite').UserConfig} */
  const base = {
    plugins: [uiInspector(), react(), tailwindcss()],
    resolve: {
      alias: {
        '@': `${opts.root}/src`,
      },
    },
    server: {
      host: '0.0.0.0',
      headers: devHeadersFromGeneratedFile(opts.root),
      // Polling, not inotify: the 9p checkout delivers no file events, so Vite never invalidates.
      watch: { usePolling: true, interval: 300 },
      port: shiftPort(opts.port ?? DEFAULT_VITE_PORT, devPortOffset()),
      strictPort: true,
      proxy: {
        '/api': {
          target: `http://localhost:${shiftPort(opts.apiProxyPort, devPortOffset())}`,
          changeOrigin: true,
          // The gateway routes by the host the worker forwards, or every `/api` call answers 421.
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq, req) => {
              const workerHost = workerHostFor(req.headers.host);
              if (workerHost) proxyReq.setHeader('host', workerHost);
            });
          },
        },
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      manifest: true,
      rolldownOptions: {
        output: {
          entryFileNames: 'assets/[name].[hash].js',
          chunkFileNames: 'assets/[name].[hash].js',
          assetFileNames: 'assets/[name].[hash].[ext]',
        },
      },
    },
  };
  return defineConfig(opts.extend ? mergeConfig(base, opts.extend) : base);
}
