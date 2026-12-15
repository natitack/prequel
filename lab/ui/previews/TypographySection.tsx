import { TypographySection } from '@workers/react-ui/settings';
import { PreviewTheme } from './_harness';

// The picker is a Select, which cannot open statically; the stories vary the selected family.
const noop = () => {};

/** The shipped default, IBM Plex Sans. */
export function Default() {
  return (
    <PreviewTheme storageKey="lab-preview-typography-default">
      <TypographySection />
    </PreviewTheme>
  );
}

/** A different family selected: only the selection is visible, as the closed trigger shows. */
export function MonospaceSelected() {
  return (
    <PreviewTheme storageKey="lab-preview-typography-mono" state={{ fontSans: 'jetbrains-mono' }}>
      <TypographySection
        options={[
          { value: 'plex', label: 'IBM Plex Sans' },
          { value: 'jetbrains-mono', label: 'JetBrains Mono' },
        ]}
      />
    </PreviewTheme>
  );
}

/** With reset, and the app's lazy font loader wired to `onLoadFont`. */
export function WithReset() {
  return (
    <PreviewTheme storageKey="lab-preview-typography-reset">
      <TypographySection showReset onReset={noop} onLoadFont={async () => {}} />
    </PreviewTheme>
  );
}
