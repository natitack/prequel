import { AppearanceSection } from '@workers/react-ui/settings';
import { PreviewTheme } from './_harness';

// The provider's two required props are explained in SettingsCard.tsx.
const noop = () => {};

/** The whole card, as a settings page composes it. */
export function Default() {
  return (
    <PreviewTheme storageKey="lab-preview-appearance-section">
      <AppearanceSection />
    </PreviewTheme>
  );
}

/** `presetVariant="dot"` swaps the labelled tiles for a compact dot row. */
export function DotPresets() {
  return (
    <PreviewTheme storageKey="lab-preview-appearance-section">
      <AppearanceSection presetVariant="dot" />
    </PreviewTheme>
  );
}

/** With the reset affordance in the card header. */
export function WithReset() {
  return (
    <PreviewTheme storageKey="lab-preview-appearance-section">
      <AppearanceSection showReset onReset={noop} />
    </PreviewTheme>
  );
}
