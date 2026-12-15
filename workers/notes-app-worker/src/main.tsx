// First, since Zod reads `jitless` as each schema is built.
import './lib/zod-jitless';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { queryRetry } from '@workers/client-runtime/api';
import { reportClientError } from '@workers/client-runtime/errors';
import { ErrorBoundary } from '@workers/react-ui';
import { ThemeProvider, bootTheme } from '@workers/react-ui/theme';
import { App } from './App';
import { notesThemeAdapter, NOTES_DEFAULT_STATE } from './lib/theme';

// One typeface in every product, whatever the viewer's OS; with no font picker, a static import.
import '@fontsource-variable/ibm-plex-sans/wght.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';

import './index.css';

// The full OKLCH scales before React mounts; public/theme-boot.js already set light or dark.
bootTheme(notesThemeAdapter);

// One retry policy for every query: a 4xx or a 503 is not asked again.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: queryRetry() } } });

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider
        adapter={notesThemeAdapter}
        defaultState={NOTES_DEFAULT_STATE}
        presetMode="derived"
      >
        <ErrorBoundary
          label="Notes"
          onError={(error, info) =>
            void reportClientError({
              error,
              app: 'notes-app',
              componentStack: info.componentStack ?? undefined,
            })
          }
        >
          <App />
        </ErrorBoundary>
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>
);
