import { Meter } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'column' };

/** A share of a whole. `format` turns the value into the figure beside the label. */
export function Default() {
  return (
    <div className="w-full max-w-xs">
      <Meter label="Context used" value={0.42} max={1} format={{ style: 'percent' }} />
    </div>
  );
}

/** `valueText` is shown and read out, so the words carry the status; the tone only paints. */
export function Tones() {
  return (
    <div className="flex w-full max-w-xs flex-col gap-5">
      <Meter label="Credits" value={380} max={500} valueText="380 of 500 left" />
      <Meter label="Credits" value={40} max={500} valueText="40 of 500 left, low" tone="warning" />
      <Meter label="Credits" value={0} max={500} valueText="None left today" tone="destructive" />
    </div>
  );
}

/** `hideLabel` keeps the name for screen readers when a heading beside the meter names it. */
export function HiddenLabel() {
  return (
    <div className="flex w-full max-w-xs flex-col gap-2">
      <h3 className="text-sm font-semibold text-neutral-12">Daily budget</h3>
      <Meter label="Daily budget" hideLabel value={64} size="sm" valueText="64% used" />
    </div>
  );
}
