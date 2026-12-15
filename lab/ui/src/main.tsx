import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastProvider } from '@workers/react-ui';
import { ThemeProvider } from '@workers/react-ui/theme';

// IBM Plex is loaded here so the lab's judgements match the faces the products render in.
import '@fontsource-variable/ibm-plex-sans/wght.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';

import './index.css';
import { Lab } from './Lab';
import { createLabThemeAdapter, LAB_DEFAULT_STATE } from './lab-theme';

// No `bootTheme()`: the lab has no `theme-boot.js` to complete, so ThemeProvider applies the theme.

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element #root not found');

// Built once: a new adapter per render changes ThemeProvider's setters, so the lab never goes idle.
const adapter = createLabThemeAdapter();

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider adapter={adapter} defaultState={LAB_DEFAULT_STATE} presetMode="derived">
      <ToastProvider>
        <Lab />
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>
);
