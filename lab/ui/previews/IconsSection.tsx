import { IconsSection } from '@workers/react-ui/settings';
import { PreviewTheme } from './_harness';

// Icon-set picker: `iconSet` has one value today, so this card documents the slot.
// The provider note is in SettingsCard.tsx.
const noop = () => {};

/** The card as the settings grid composes it. */
export function Default() {
  return (
    <PreviewTheme storageKey="lab-preview-icons-section">
      <IconsSection />
    </PreviewTheme>
  );
}

/** With the reset affordance in the header. */
export function WithReset() {
  return (
    <PreviewTheme storageKey="lab-preview-icons-section">
      <IconsSection showReset onReset={noop} />
    </PreviewTheme>
  );
}
