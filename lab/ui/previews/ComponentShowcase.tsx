import { ComponentShowcase } from '@workers/react-ui/settings';
import { PreviewTheme } from './_harness';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
  minHeight: 700,
};

// The component half of ThemePreview: real primitives, so a theme edit shows them in use.
/** The shipped theme. */
export function Default() {
  return (
    <PreviewTheme storageKey="lab-preview-showcase-default">
      <ComponentShowcase />
    </PreviewTheme>
  );
}

/** Square corners — radius reaches every control through the rounded-* tiers. */
export function SquareCorners() {
  return (
    <PreviewTheme storageKey="lab-preview-showcase-square" state={{ radius: 0 }}>
      <ComponentShowcase />
    </PreviewTheme>
  );
}

/** Dark mode. Without a `bg-surface-page` wrapper, the light card leaves light text on white. */
export function DarkMode() {
  return (
    <PreviewTheme storageKey="lab-preview-showcase-dark" state={{ mode: 'dark' }}>
      <div className="bg-surface-page p-6">
        <ComponentShowcase />
      </div>
    </PreviewTheme>
  );
}
