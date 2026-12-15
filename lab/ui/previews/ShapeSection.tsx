import { ShapeSection } from '@workers/react-ui/settings';
import { PreviewTheme } from './_harness';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
  minHeight: 600,
};

// Corner-radius picker: one slider moves the `rounded-*` tiers together.
const noop = () => {};

/** The default radius, 0.5rem. */
export function Default() {
  return (
    <PreviewTheme storageKey="lab-preview-shape-default">
      <ShapeSection />
    </PreviewTheme>
  );
}

/** Square corners — the bottom of the radius scale. */
export function Square() {
  return (
    <PreviewTheme storageKey="lab-preview-shape-square" state={{ radius: 0 }}>
      <ShapeSection />
    </PreviewTheme>
  );
}

/** The top of the scale, with the reset affordance the section shows once it diverges. */
export function RoundedWithReset() {
  return (
    <PreviewTheme storageKey="lab-preview-shape-round" state={{ radius: 1 }}>
      <ShapeSection showReset onReset={noop} />
    </PreviewTheme>
  );
}
