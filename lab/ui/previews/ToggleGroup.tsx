import { useState } from 'react';
import { ToggleGroup } from '@workers/react-ui';
import Bold from 'lucide-react/dist/esm/icons/bold.mjs';
import Italic from 'lucide-react/dist/esm/icons/italic.mjs';
import Underline from 'lucide-react/dist/esm/icons/underline.mjs';

// Compound: ToggleGroup root + Item. The value is an array and may be empty; a press releases.
// For exactly one selected item, use SegmentedControl, which adds that rule.

/** The canonical use: one of a few, releasable. Tab enters at the pressed item; arrows move. */
export function Default() {
  const [value, setValue] = useState(['month']);
  return (
    <ToggleGroup aria-label="Highlight a range" value={value} onValueChange={setValue}>
      <ToggleGroup.Item value="week">Week</ToggleGroup.Item>
      <ToggleGroup.Item value="month">Month</ToggleGroup.Item>
      <ToggleGroup.Item value="year">Year</ToggleGroup.Item>
    </ToggleGroup>
  );
}

/** `multiple` keeps several pressed: independent switches that belong together. */
export function Multiple() {
  const [value, setValue] = useState(['bold', 'underline']);
  return (
    <ToggleGroup aria-label="Text style" multiple value={value} onValueChange={setValue}>
      <ToggleGroup.Item value="bold" aria-label="Bold">
        <Bold className="h-4 w-4" aria-hidden />
      </ToggleGroup.Item>
      <ToggleGroup.Item value="italic" aria-label="Italic">
        <Italic className="h-4 w-4" aria-hidden />
      </ToggleGroup.Item>
      <ToggleGroup.Item value="underline" aria-label="Underline">
        <Underline className="h-4 w-4" aria-hidden />
      </ToggleGroup.Item>
    </ToggleGroup>
  );
}

/** The two sizes. Both keep the 44px touch floor below `md`. */
export function Sizes() {
  return (
    <div className="flex flex-col items-start gap-3">
      {(['sm', 'md'] as const).map((size) => (
        <ToggleGroup key={size} aria-label={`Range, ${size}`} defaultValue={['week']}>
          <ToggleGroup.Item value="week" size={size}>
            Week
          </ToggleGroup.Item>
          <ToggleGroup.Item value="month" size={size}>
            Month
          </ToggleGroup.Item>
        </ToggleGroup>
      ))}
    </div>
  );
}

/** Disabled as a whole, and one item alone. */
export function Disabled() {
  return (
    <div className="flex flex-col items-start gap-3">
      <ToggleGroup aria-label="Range, disabled" disabled defaultValue={['week']}>
        <ToggleGroup.Item value="week">Week</ToggleGroup.Item>
        <ToggleGroup.Item value="month">Month</ToggleGroup.Item>
      </ToggleGroup>
      <ToggleGroup aria-label="Range, one item disabled" defaultValue={['week']}>
        <ToggleGroup.Item value="week">Week</ToggleGroup.Item>
        <ToggleGroup.Item value="month" disabled>
          Month
        </ToggleGroup.Item>
        <ToggleGroup.Item value="year">Year</ToggleGroup.Item>
      </ToggleGroup>
    </div>
  );
}
