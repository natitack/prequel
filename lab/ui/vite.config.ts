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
    // 5199 is the top of the lab's band, so no scaffolded product can claim it.
    port: 5199,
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
