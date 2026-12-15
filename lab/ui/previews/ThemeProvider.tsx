import { Badge, Button, Card, CardContent, CardHeader } from '@workers/react-ui';
import { ThemeModeControl, PalettePreview } from '@workers/react-ui/settings';
import { PreviewTheme } from './_harness';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
  minHeight: 600,
};

// Root wrapper for runtime theming: it writes the OKLCH scales onto `<html>`.
// Ordinary components are themed without it; the stylesheet ships the default palette.
// The state seeds from `adapter.load()`, so the adapter's `defaults` render first.
/** The canonical wrap: provider at the root, ordinary components inside it. */
export function Default() {
  return (
    <PreviewTheme storageKey="lab-preview-provider-default">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <h3 className="text-lg font-semibold text-neutral-12">Weekly summary</h3>
            <Badge variant="outline" color="accent">
              Synced
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-3">
            <p className="text-sm text-neutral-11">
              Everything below the provider reads the same generated scales.
            </p>
            <div className="flex items-center gap-3">
              <Button variant="solid" color="accent" size="sm">
                View activity
              </Button>
              <Button variant="outline" color="neutral" size="sm">
                Export
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </PreviewTheme>
  );
}

/**
 * The reason to mount one at all: a control inside the tree re-themes everything
 * above and below it, live. Anything from the settings entry needs this.
 */
export function DrivesRuntimeTheming() {
  return (
    <PreviewTheme storageKey="lab-preview-provider-runtime">
      <div className="flex flex-col gap-4">
        <ThemeModeControl />
        <PalettePreview />
      </div>
    </PreviewTheme>
  );
}

/** A different seed hue in the adapter's defaults regenerates every scale. */
export function AtAnotherHue() {
  return (
    <PreviewTheme storageKey="lab-preview-provider-hue" state={{ primaryHue: 20 }}>
      <div className="flex items-center gap-3">
        <Button variant="solid" color="accent" size="sm">
          Primary
        </Button>
        <Badge variant="solid" color="accent">
          Accent
        </Badge>
        <Badge variant="outline" color="category">
          Category
        </Badge>
      </div>
    </PreviewTheme>
  );
}
