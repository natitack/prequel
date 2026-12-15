import { ThemePreview } from '@workers/react-ui/settings';
import { PreviewTheme } from './_harness';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
  minHeight: 1200,
};

// The live specimen column: the generated palette plus a component showcase.
/** Both halves: palette above, component showcase below. */
export function Default() {
  return (
    <PreviewTheme storageKey="lab-preview-theme-preview">
      <ThemePreview />
    </PreviewTheme>
  );
}

/** Palette only — for a narrow column where the showcase would not fit. */
export function PaletteOnly() {
  return (
    <PreviewTheme storageKey="lab-preview-theme-preview-palette">
      <ThemePreview showComponents={false} />
    </PreviewTheme>
  );
}

/** Components only, at a different seed hue — the specimen tracks the live theme. */
export function ComponentsAtAnotherHue() {
  return (
    <PreviewTheme storageKey="lab-preview-theme-preview-components" state={{ primaryHue: 260 }}>
      <ThemePreview showPalette={false} />
    </PreviewTheme>
  );
}
