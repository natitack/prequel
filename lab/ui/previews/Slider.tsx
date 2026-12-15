import { Slider } from '@workers/react-ui';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  audit: {
    tap:
      'Base UI backs the custom thumb with a 16x16 `position: fixed` proxy ' +
      '<input type="range"> that is never what a finger hits — the real target ' +
      'is the Root, which already carries `min-h-11 md:min-h-*`. Measured: the ' +
      'only tap findings on this subject are those proxies',
  },
};

// Slider fills its container, so a cell needs a sized wrapper or the render check sees it blank.

/** The canonical use: a labelled value with its current reading. */
export function Default() {
  return (
    <div className="w-full max-w-sm">
      <div className="mb-2 flex items-center justify-between">
        <label className="text-xs font-medium text-neutral-11">Corner radius</label>
        <span className="text-xs tabular-nums text-neutral-11">0.5 rem</span>
      </div>
      <Slider defaultValue={50} aria-label="Corner radius" />
    </div>
  );
}

/** An array value gives multiple thumbs — a range selection. */
export function Range() {
  return (
    <div className="w-full max-w-sm">
      <div className="mb-2 flex items-center justify-between">
        <label className="text-xs font-medium text-neutral-11">Pace band</label>
        <span className="text-xs tabular-nums text-neutral-11">4:30 – 5:45 /km</span>
      </div>
      <Slider defaultValue={[30, 70]} aria-label="Pace band" />
    </div>
  );
}

/**
 * `marks` are numeric dots; labels go in a row beneath, since a `{value, label}` mark paints
 * its label over the track and thumb.
 */
export function WithMarks() {
  return (
    <div className="w-full max-w-sm">
      <label className="mb-2 block text-xs font-medium text-neutral-11">Effort level</label>
      <Slider
        defaultValue={3}
        min={1}
        max={5}
        step={1}
        marks={[1, 3, 5]}
        aria-label="Effort level"
      />
      <div className="mt-2 flex items-center justify-between text-xs text-neutral-10">
        <span>Easy</span>
        <span>Tempo</span>
        <span>Max</span>
      </div>
    </div>
  );
}

/** Size presets, plus the disabled state. */
export function SizesAndDisabled() {
  return (
    <div className="flex w-full max-w-sm flex-col gap-6">
      <Slider size="sm" defaultValue={25} aria-label="Small" />
      <Slider size="md" defaultValue={50} aria-label="Medium" />
      <Slider size="lg" defaultValue={75} aria-label="Large" />
      <Slider defaultValue={40} disabled aria-label="Disabled" />
    </div>
  );
}
