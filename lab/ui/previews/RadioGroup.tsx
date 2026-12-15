import { useState } from 'react';
import { RadioGroup } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'column' };

/** One choice from a few, all visible. One Tab stop; the arrow keys move and select. */
export function Default() {
  const [value, setValue] = useState('mon');
  return (
    <RadioGroup aria-label="Week starts on" value={value} onValueChange={setValue}>
      <RadioGroup.Item value="sat">Saturday</RadioGroup.Item>
      <RadioGroup.Item value="sun">Sunday</RadioGroup.Item>
      <RadioGroup.Item value="mon">Monday</RadioGroup.Item>
    </RadioGroup>
  );
}

/** A description names what an option changes; a disabled item is skipped by the arrow keys. */
export function WithDescriptions() {
  const [value, setValue] = useState('all');
  return (
    <RadioGroup aria-label="Who can see this" value={value} onValueChange={setValue}>
      <RadioGroup.Item value="all" description="Anyone with the link.">
        Public
      </RadioGroup.Item>
      <RadioGroup.Item value="owners" description="Accounts on the access list.">
        Owners
      </RadioGroup.Item>
      <RadioGroup.Item value="none" disabled description="Not available on this plan.">
        Nobody
      </RadioGroup.Item>
    </RadioGroup>
  );
}

const SWATCHES = [
  { value: 'chart-1', label: 'Series 1' },
  { value: 'chart-2', label: 'Series 2' },
  { value: 'chart-3', label: 'Series 3' },
  { value: 'chart-4', label: 'Series 4' },
  { value: 'chart-5', label: 'Series 5' },
];

/** `RadioGroup.Swatch` is the item for a drawn choice: named by `label`, painted by `style`. */
export function Swatches() {
  const [value, setValue] = useState('chart-2');
  return (
    <RadioGroup
      aria-label="Category colour"
      orientation="horizontal"
      className="gap-x-1"
      value={value}
      onValueChange={setValue}
    >
      {SWATCHES.map((swatch) => (
        <RadioGroup.Swatch
          key={swatch.value}
          value={swatch.value}
          label={swatch.label}
          style={{ backgroundColor: `var(--${swatch.value})` }}
        />
      ))}
    </RadioGroup>
  );
}

/** `orientation="horizontal"` lays the items in a row that wraps. */
export function Horizontal() {
  const [value, setValue] = useState('kg');
  return (
    <RadioGroup aria-label="Units" orientation="horizontal" value={value} onValueChange={setValue}>
      <RadioGroup.Item value="kg">Kilograms</RadioGroup.Item>
      <RadioGroup.Item value="lb">Pounds</RadioGroup.Item>
    </RadioGroup>
  );
}
