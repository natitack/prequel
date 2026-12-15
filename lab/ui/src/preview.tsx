import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastProvider } from '@workers/react-ui';
import { ThemeProvider, useTheme, type ThemeState } from '@workers/react-ui/theme';

import '@fontsource-variable/ibm-plex-sans/wght.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';

import './index.css';
import { Stage } from './Stage';
import { forceState } from './force-state';
import { createLabThemeAdapter, LAB_DEFAULT_STATE } from './lab-theme';
import { readView } from './lab-url';

/** The bare stage: the lab's providers and `Stage` with no chrome, so screenshots match clicks. */
const view = readView();

// Applied before mount, so the first paint already shows the forced state.
if (view.forceState) {
  const apply = () => forceState(view.forceState as NonNullable<typeof view.forceState>);
  apply();
  window.addEventListener('load', apply);
}

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element #root not found');

const adapter = createLabThemeAdapter();

/**
 * Keeps an embedded preview in step with its shell: `storage` fires only in other documents, so
 * the shell's writes are applied in place rather than by reloading the iframe.
 */
function ThemeSync() {
  const { setThemeValues } = useTheme();

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== adapter.storageKey || !event.newValue) return;
      try {
        setThemeValues(JSON.parse(event.newValue) as Partial<ThemeState>);
      } catch {
        // A half-written or hand-edited value is not worth taking the lab down.
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [setThemeValues]);

  return null;
}

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider adapter={adapter} defaultState={LAB_DEFAULT_STATE} presetMode="derived">
      <ToastProvider>
        <ThemeSync />
        <div className="min-h-screen bg-surface-page p-8 text-neutral-12">
          {view.component ? (
            <Stage component={view.component} story={view.story} bare={view.bare} />
          ) : (
            <p className="text-sm text-neutral-11">
              Pass <code>?c=&lt;Component&gt;</code> to render one subject.
            </p>
          )}
        </div>
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>
);
