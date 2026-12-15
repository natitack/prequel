import { PresetSwatches } from '@workers/react-ui/settings';
import { PreviewTheme } from './_harness';

// Renders the built-in `THEME_PRESETS`; picks write through `ThemeProvider` context.
/** `variant="tile"` (the default): labelled tiles, for a full settings card. */
export function Default() {
  return (
    <PreviewTheme storageKey="lab-preview-preset-swatches">
      <PresetSwatches />
    </PreviewTheme>
  );
}

/** `variant="dot"`: bare colour dots, for a compact row. */
export function Dots() {
  return (
    <PreviewTheme storageKey="lab-preview-preset-swatches">
      <PresetSwatches variant="dot" />
    </PreviewTheme>
  );
}

/** `showCustom` adds a "Custom" affordance once a hue is moved off every preset. */
export function WithCustom() {
  return (
    <PreviewTheme storageKey="lab-preview-preset-swatches">
      <div className="flex flex-col gap-4">
        <PresetSwatches variant="dot" showCustom />
        <PresetSwatches variant="tile" showCustom />
      </div>
    </PreviewTheme>
  );
}
