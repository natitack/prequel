import { ColorSliders } from '@workers/react-ui/settings';
import { PreviewTheme } from './_harness';

// Reads and writes the theme through ThemeProvider context; it takes no value or onChange props.
/** The full control: hero swatch, hue/brightness/vibrancy sliders, quick-pick pills. */
export function Default() {
  return (
    <PreviewTheme storageKey="lab-preview-color-sliders">
      <ColorSliders />
    </PreviewTheme>
  );
}

/** `layout="grid"` puts the sliders in columns at `sm+`, for a settings page. */
export function GridWithoutHero() {
  return (
    <PreviewTheme storageKey="lab-preview-color-sliders">
      <ColorSliders layout="grid" showHero={false} showQuickPicks={false} />
    </PreviewTheme>
  );
}

/** The hero swatch alone — the resolved seed hex, without the preset pills. */
export function HeroWithoutQuickPicks() {
  return (
    <PreviewTheme storageKey="lab-preview-color-sliders">
      <ColorSliders showQuickPicks={false} />
    </PreviewTheme>
  );
}
