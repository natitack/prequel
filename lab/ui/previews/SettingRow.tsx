import { useState } from 'react';
import {
  NumberField,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
} from '@workers/react-ui';
import { SettingRow, SettingsPanel } from '@workers/react-ui/settings';
import { Search } from 'lucide-react';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'column' };

const DAYS = { mon: 'Monday', sat: 'Saturday', sun: 'Sunday' };

/** The row names its control, as a switch has no `id` or label; a label click toggles it. */
export function Default() {
  const [on, setOn] = useState(true);
  return (
    <div className="w-full max-w-md">
      <SettingRow label="Rest timer" description="Starts when a set is logged.">
        <Switch checked={on} onCheckedChange={setOn} />
      </SettingRow>
    </div>
  );
}

/** A glyph before the label marks what the row turns on; the label still names the control. */
export function WithIcon() {
  const [on, setOn] = useState(true);
  return (
    <div className="w-full max-w-md">
      <SettingRow
        label="Search"
        icon={<Search className="size-4" />}
        description="Search the web and read pages."
      >
        <Switch checked={on} onCheckedChange={setOn} />
      </SettingRow>
    </div>
  );
}

/** At 375 a wide control drops under its label; from `sm` every row is one line. */
export function Controls() {
  const [on, setOn] = useState(false);
  const [rest, setRest] = useState<number | null>(90);
  const [day, setDay] = useState('mon');
  const [units, setUnits] = useState('metric');
  return (
    <SettingsPanel className="w-full max-w-md">
      <SettingRow label="Keep screen on" description="While a workout is open.">
        <Switch checked={on} onCheckedChange={setOn} />
      </SettingRow>
      <SettingRow label="Default rest" description="Seconds between sets.">
        <NumberField value={rest} onValueChange={setRest} min={0} step={15} size="sm" />
      </SettingRow>
      <SettingRow label="Week starts on" nativeLabel={false}>
        <Select value={day} onValueChange={setDay} items={DAYS}>
          <SelectTrigger scale="sm" className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(DAYS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </SettingRow>
      <SettingRow label="Units">
        <SegmentedControl
          ariaLabel="Units"
          size="sm"
          value={units}
          onChange={setUnits}
          options={[
            { value: 'metric', label: 'kg' },
            { value: 'imperial', label: 'lb' },
          ]}
        />
      </SettingRow>
    </SettingsPanel>
  );
}

/** `layout="stacked"` puts the label above a control that wants the full width. */
export function Stacked() {
  const [units, setUnits] = useState('metric');
  return (
    <div className="w-full max-w-md">
      <SettingRow label="Units" description="How weights are shown and entered." layout="stacked">
        <SegmentedControl
          ariaLabel="Units"
          fullWidth
          value={units}
          onChange={setUnits}
          options={[
            { value: 'metric', label: 'Kilograms' },
            { value: 'imperial', label: 'Pounds' },
          ]}
        />
      </SettingRow>
    </div>
  );
}

/** A `Textarea` row names and describes the field; a label click focuses it. */
export function WithTextarea() {
  const [intent, setIntent] = useState('Base building until March, then a half marathon block.');
  return (
    <SettingsPanel className="w-full max-w-md">
      <SettingRow
        label="Training intent"
        description="Every report is written knowing this, so an easy week reads as a plan."
        layout="stacked"
      >
        <Textarea rows={3} value={intent} onChange={(event) => setIntent(event.target.value)} />
      </SettingRow>
    </SettingsPanel>
  );
}
