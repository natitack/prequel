import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { uiInspector } from '@workers/ui-inspector';
import { resolve } from 'node:path';

/**
 * The design lab's Vite config: the products' `react()` and `tailwindcss()` chain, with no backend.
 */
export default defineConfig({
  // uiInspector goes first: `react()` must see its `oxc.jsx` config, and it is dev-only.
  plugins: [uiInspector(), react(), tailwindcss()],
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
    },
  },
  server: {
    host: '0.0.0.0',
    // Polls: inotify never fires on this 9p mount, so Vite's watcher would miss every edit.
    watch: { usePolling: true, interval: 300 },
    // DESIGN_LAB_PORT in scripts/lib/ports.mjs, which reserves it from every scaffolded product.
    port: 5198,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        preview: resolve(import.meta.dirname, 'preview.html'),
      },
    },
  },
});
