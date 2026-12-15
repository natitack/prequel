import { ColorSection } from '@workers/react-ui/settings';
import { PreviewTheme } from './_harness';

// Card-level section: the SettingsCard shell, ColorSliders and the harmony picker.
const noop = () => {};

/** The whole card, as a settings page composes it. */
export function Default() {
  return (
    <PreviewTheme storageKey="lab-preview-color-section">
      <ColorSection />
    </PreviewTheme>
  );
}

/** With the reset affordance — shown only once the live colour diverges. */
export function WithReset() {
  return (
    <PreviewTheme storageKey="lab-preview-color-section">
      <ColorSection showReset onReset={noop} />
    </PreviewTheme>
  );
}

/** Trimmed down: no harmony collapsible, no hero swatch, no quick-picks. */
export function Minimal() {
  return (
    <PreviewTheme storageKey="lab-preview-color-section">
      <ColorSection showHarmony={false} showHero={false} showQuickPicks={false} />
    </PreviewTheme>
  );
}
