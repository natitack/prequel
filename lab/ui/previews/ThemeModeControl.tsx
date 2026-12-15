import { ThemeModeControl } from '@workers/react-ui/settings';
import { PreviewTheme } from './_harness';
// Reads and writes `mode` through ThemeProvider context; it takes no value or onChange props.
/** Light, Dark and System, with the stored mode selected; the group is named "Theme". */
export function Default() {
  return (
    <PreviewTheme storageKey="lab-preview-theme-mode">
      <ThemeModeControl />
    </PreviewTheme>
  );
}

/** `iconOnly` drops the text labels for tight chrome, such as an app bar. */
export function IconOnly() {
  return (
    <PreviewTheme storageKey="lab-preview-theme-mode">
      <ThemeModeControl iconOnly />
    </PreviewTheme>
  );
}

/** `showDescriptions` adds a tooltip per option; off by default, since it restates the label. */
export function WithDescriptions() {
  return (
    <PreviewTheme storageKey="lab-preview-theme-mode">
      <ThemeModeControl showDescriptions />
    </PreviewTheme>
  );
}

/** The size axis. */

export function Sizes() {
  return (
    <PreviewTheme storageKey="lab-preview-theme-mode">
      <div className="flex flex-col items-start gap-3">
        <ThemeModeControl size="sm" ariaLabel="Theme, small" />
        <ThemeModeControl size="md" ariaLabel="Theme, medium" />
      </div>
    </PreviewTheme>
  );
}

/** `fullWidth` shares a narrow container between the segments, so they stay on one row. */
export function FullWidth() {
  return (
    <PreviewTheme storageKey="lab-preview-theme-mode">
      <div className="w-full max-w-72">
        <ThemeModeControl fullWidth />
      </div>
    </PreviewTheme>
  );
}
