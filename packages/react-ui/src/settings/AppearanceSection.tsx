/**
 * AppearanceSection — the mode picker plus the preset grid, in one card.
 *
 * Named for the whole card: it holds the mode control as well as the presets.
 */
import { Palette } from 'lucide-react';
import { SettingsCard } from './SettingsCard';
import { ThemeModeControl } from './ThemeModeControl';
import { PresetSwatches, type PresetSwatchVariant } from './PresetSwatches';

export interface AppearanceSectionProps {
  /** Preset picker shape. Default `'tile'`. */
  presetVariant?: PresetSwatchVariant;
  showReset?: boolean;
  onReset?: () => void;
}

export function AppearanceSection({
  presetVariant = 'tile',
  showReset = false,
  onReset,
}: AppearanceSectionProps = {}) {
  return (
    <SettingsCard
      icon={Palette}
      title="Appearance"
      showReset={showReset}
      onReset={onReset}
      resetAriaLabel="Reset appearance to default"
      resetTestId="appearance-reset"
    >
      <div className="flex items-center justify-between mb-5">
        <span className="text-sm font-medium text-neutral-12">Mode</span>
        <ThemeModeControl />
      </div>

      <div className="mb-2">
        <span className="text-sm font-medium text-neutral-12">Preset</span>
      </div>
      <PresetSwatches variant={presetVariant} showCustom />
    </SettingsCard>
  );
}
