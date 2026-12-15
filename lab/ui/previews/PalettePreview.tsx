import { PalettePreview } from '@workers/react-ui/settings';
import { PreviewTheme } from './_harness';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
  minHeight: 700,
};

// The palette half of ThemePreview, usable on its own: it renders the live theme's scales.
/** The shipped theme: primary at 140°, triadic, with the derived secondary. */
export function Default() {
  return (
    <PreviewTheme storageKey="lab-preview-palette-default">
      <PalettePreview />
    </PreviewTheme>
  );
}

/** A different seed hue regenerates every scale — the whole point of the system. */
export function AtHue260() {
  return (
    <PreviewTheme storageKey="lab-preview-palette-260" state={{ primaryHue: 260 }}>
      <PalettePreview />
    </PreviewTheme>
  );
}

/** Dark mode: scales are generated per mode. `bg-surface-page` keeps the labels legible. */
export function DarkMode() {
  return (
    <PreviewTheme storageKey="lab-preview-palette-dark" state={{ mode: 'dark' }}>
      <div className="bg-surface-page p-6">
        <PalettePreview />
      </div>
    </PreviewTheme>
  );
}
