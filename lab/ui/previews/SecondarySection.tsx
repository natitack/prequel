import { SecondarySection } from '@workers/react-ui/settings';
import { PreviewTheme } from './_harness';

// `ThemeProvider` seeds from `adapter.load()`, not `defaultState` (the reset target), so a preview
// builds the adapter with its values as the defaults. Each story gets its own `storageKey`.
const noop = () => {};

/** `source: 'harmony'`, the shipped default: the hue comes from the harmony rotation. */
export function Default() {
  return (
    <PreviewTheme storageKey="lab-preview-secondary-default">
      <SecondarySection />
    </PreviewTheme>
  );
}

/** `source: 'custom'`: a hand-picked hue, for a primary whose harmony rotations clash. */
export function CustomHue() {
  return (
    <PreviewTheme
      storageKey="lab-preview-secondary-custom"
      state={{ secondarySource: 'custom', secondaryHue: 269 }}
    >
      <SecondarySection />
    </PreviewTheme>
  );
}

/** Turned off — the state in which no `--secondary-*` scale is written at all. */
export function Off() {
  return (
    <PreviewTheme storageKey="lab-preview-secondary-off" state={{ secondarySource: 'off' }}>
      <SecondarySection showReset onReset={noop} />
    </PreviewTheme>
  );
}
