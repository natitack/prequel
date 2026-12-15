import { useState } from 'react';
import { NumberField } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'column' };

/** Type a number or step it: the buttons and the arrow keys add `step`. */
export function Default() {
  const [value, setValue] = useState<number | null>(90);
  return (
    <NumberField
      aria-label="Rest seconds"
      value={value}
      onValueChange={setValue}
      min={0}
      step={15}
    />
  );
}

/** At a bound the button that would pass it is disabled. */
export function Bounded() {
  const [value, setValue] = useState<number | null>(1);
  return <NumberField aria-label="Sets" value={value} onValueChange={setValue} min={1} max={10} />;
}

/** `format` shows the value as a unit, a percentage or a currency. */
export function Formatted() {
  const [value, setValue] = useState<number | null>(2.5);
  return (
    <NumberField
      aria-label="Plate increment"
      value={value}
      onValueChange={setValue}
      min={0}
      step={0.5}
      format={{ style: 'unit', unit: 'kilogram', maximumFractionDigits: 1 }}
    />
  );
}

/** The size axis, and disabled. Below `md` the buttons are 44px at either size. */
export function Sizes() {
  return (
    <div className="flex flex-col items-start gap-3">
      <NumberField aria-label="Small" size="sm" value={8} />
      <NumberField aria-label="Medium" size="md" value={8} />
      <NumberField aria-label="Disabled" value={8} disabled />
    </div>
  );
}

/**
 * Bound to a saved value that only a commit changes: a blank or `.` draft restores it.
 * Typing 0.2 saves 0.5, the floor, and shows it.
 */
export function Drafts() {
  const [saved, setSaved] = useState(2.5);
  return (
    <div className="flex flex-col items-start gap-2">
      <NumberField
        aria-label="Weight increment"
        value={saved}
        onValueCommitted={(next) => {
          if (next !== null) setSaved(next);
        }}
        min={0.5}
        step={2.5}
        format={{ maximumFractionDigits: 2 }}
      />
      <p className="text-sm text-neutral-11 tabular-nums">Saved: {saved}</p>
    </div>
  );
}
