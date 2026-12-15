import {
  AppearanceSection,
  ColorSection,
  SecondarySection,
  ShapeSection,
  TypographySection,
} from '@workers/react-ui/settings';

// Every control is a component the products ship from `@workers/react-ui/settings`, so the lab
// drives the real settings panel: a regression in `ColorSliders` shows up as you change a colour.
// They take no props and act on the nearest ThemeProvider.
export function ThemeDrawer() {
  return (
    <div className="grid gap-4">
      <AppearanceSection />
      <ColorSection />
      <SecondarySection />
      <ShapeSection />
      <TypographySection />
    </div>
  );
}
