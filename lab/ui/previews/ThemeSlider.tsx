import { ThemeSlider } from '@workers/react-ui/settings';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'column',
};

// A context-free controlled numeric input; it never touches ThemeProvider.
// Other settings controls are built from it, so an app can reuse it for any numeric preference.
const noop = () => {};

/** The canonical use: a labelled slider with a numeric readout. */
export function Default() {
  return (
    <div className="w-full max-w-[420px]">
      <ThemeSlider
        id="brightness"
        label="Brightness"
        min={0}
        max={100}
        value={59}
        onChange={noop}
      />
    </div>
  );
}

/** `unit` suffixes the readout; `valueLabel` overrides it entirely. */
export function ReadoutFormats() {
  return (
    <div className="flex w-full max-w-[420px] flex-col gap-5">
      <ThemeSlider id="hue" label="Hue" min={0} max={360} value={140} onChange={noop} unit="°" />
      <ThemeSlider
        id="radius"
        label="Corner radius"
        min={0}
        max={1.5}
        step={0.25}
        value={0.5}
        onChange={noop}
        valueLabel="0.50rem"
      />
    </div>
  );
}

/**
 * `trackStyle` paints the track — the colour controls pass computed gradients so
 * the track itself previews the value it is selecting.
 */
export function GradientTrack() {
  return (
    <div className="flex w-full max-w-[420px] flex-col gap-5">
      <ThemeSlider
        id="hue-ramp"
        label="Hue"
        min={0}
        max={360}
        value={140}
        onChange={noop}
        unit="°"
        trackStyle={{
          background:
            'linear-gradient(to right, #e5484d, #e2861a, #a8a400, #2c9600, #12a594, #0091ff, #6e56cf, #d6409f, #e5484d)',
        }}
      />
      <ThemeSlider
        id="vibrancy"
        label="Vibrancy"
        min={0}
        max={40}
        value={19}
        onChange={noop}
        trackStyle={{ background: 'linear-gradient(to right, #8b8d98, #2c9600)' }}
      />
    </div>
  );
}
