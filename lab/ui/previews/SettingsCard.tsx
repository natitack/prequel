import {
  PresetSwatches,
  SettingRow,
  SettingsCard,
  ThemeModeControl,
} from '@workers/react-ui/settings';
import Palette from 'lucide-react/dist/esm/icons/palette.mjs';
import Ruler from 'lucide-react/dist/esm/icons/ruler.mjs';
import Type from 'lucide-react/dist/esm/icons/type.mjs';
import { PreviewTheme } from './_harness';

// Settings components read a `ThemeProvider` above them. It needs `adapter` (its `load()`
// runs during the first render, for persistence) and `defaultState` (the reset target).
const noop = () => {};

/** The shell every settings section is built from: icon, `<h3>` title, content. */
export function Default() {
  return (
    <PreviewTheme storageKey="lab-preview-settings-card">
      <SettingsCard icon={Palette} title="Color">
        <p className="text-sm text-neutral-11">
          Pick the seed hue. Every scale in the interface is generated from it, so one slider
          re-themes the whole product.
        </p>
      </SettingsCard>
    </PreviewTheme>
  );
}

/**
/**
 * The reset affordance renders only when `showReset` and `onReset` are both set, so sections
 * hide it until the live state diverges.
 */
export function WithReset() {
  return (
    <PreviewTheme storageKey="lab-preview-settings-card">
      <div className="flex flex-col gap-4">
        <SettingsCard
          icon={Ruler}
          title="Shape"
          showReset
          onReset={noop}
          resetAriaLabel="Reset shape to default"
        >
          <p className="text-sm text-neutral-11">
            Corner radius, applied by element scale — controls, surfaces and windows each round at
            their own tier rather than one value everywhere.
          </p>
        </SettingsCard>

        <SettingsCard icon={Type} title="Typography">
          <p className="text-sm text-neutral-11">
            Interface font and scale. Body copy stays at 16px so long-form pages remain comfortable
            to read.
          </p>
        </SettingsCard>
      </div>
    </PreviewTheme>
  );
}

/** No icon or title under a section heading: a description, divided rows, and the same reset. */
export function Untitled() {
  return (
    <PreviewTheme storageKey="lab-preview-settings-card">
      <SettingsCard
        description="Saved to this device only."
        divided
        showReset
        onReset={noop}
        resetAriaLabel="Reset appearance"
      >
        <SettingRow label="Theme" layout="stacked" nativeLabel={false}>
          <ThemeModeControl size="sm" />
        </SettingRow>
        <SettingRow label="Preset" layout="stacked" nativeLabel={false}>
          <PresetSwatches variant="dot" />
        </SettingRow>
      </SettingsCard>
    </PreviewTheme>
  );
}

/** Cards stack into a settings column; the header stays fixed while content varies. */
export function InAColumn() {
  return (
    <PreviewTheme storageKey="lab-preview-settings-card">
      <div className="flex flex-col gap-4">
        <SettingsCard icon={Palette} title="Appearance">
          <div className="flex flex-col gap-2 text-sm text-neutral-11">
            <span>Mode, preset and accent live together.</span>
            <span className="text-neutral-12">Saved to this device only.</span>
          </div>
        </SettingsCard>
        <SettingsCard icon={Ruler} title="Density">
          <p className="text-sm text-neutral-11">Comfortable — the default row height.</p>
        </SettingsCard>
      </div>
    </PreviewTheme>
  );
}
