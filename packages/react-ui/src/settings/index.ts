/**
 * `@workers/react-ui/settings`: the appearance panel, its own entry, so `./theme` stays out of
 * every primitive's module graph. Field controls are bare; card sections bring their own header.
 */

export { SettingsCard, type SettingsCardProps } from './SettingsCard';
export {
  SettingsPanel,
  settingsPanelVariants,
  settingsPanelHeaderVariants,
  settingsPanelTitleVariants,
  settingsPanelBodyVariants,
  type SettingsPanelProps,
  type SettingsPanelTone,
} from './SettingsPanel';
export {
  SettingRow,
  settingRowVariants,
  settingRowTextVariants,
  settingRowLabelVariants,
  settingRowDescriptionVariants,
  settingRowControlVariants,
  type SettingRowProps,
  type SettingRowLayout,
  type SettingRowDensity,
} from './SettingRow';
export {
  SettingsLayout,
  settingsLayoutVariants,
  settingsNavLinkVariants,
  settingsBackLinkVariants,
  type SettingsLayoutProps,
  type SettingsLinkProps,
  type SettingsSection,
} from './SettingsLayout';

// Field-level controls.
export { ThemeSlider, type ThemeSliderProps } from './ThemeSlider';
export { ThemeModeControl, type ThemeModeControlProps } from './ThemeModeControl';
export {
  TimeZoneSetting,
  listTimeZones,
  timeZoneToAdopt,
  type TimeZoneSettingProps,
} from './TimeZoneSetting';
export {
  PresetSwatches,
  type PresetSwatchesProps,
  type PresetSwatchVariant,
} from './PresetSwatches';
export { ColorSliders, type ColorSlidersProps } from './ColorSliders';

// Card-level sections.
export { AppearanceSection, type AppearanceSectionProps } from './AppearanceSection';
export { ColorSection, type ColorSectionProps } from './ColorSection';
export { SecondarySection, type SecondarySectionProps } from './SecondarySection';
export {
  TypographySection,
  type TypographySectionProps,
  type FontOption,
} from './TypographySection';
export { ShapeSection, RADIUS_STOPS, type ShapeSectionProps } from './ShapeSection';
export { IconsSection, type IconsSectionProps } from './IconsSection';

// Exported here because their suites render them; knip keeps package-entry exports.
export {
  ThemePreview,
  PalettePreview,
  ComponentShowcase,
  type ThemePreviewProps,
} from './ThemePreview';
