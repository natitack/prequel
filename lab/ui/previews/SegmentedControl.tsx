import { SegmentedControl } from '@workers/react-ui';
import CalendarDays from 'lucide-react/dist/esm/icons/calendar-days.mjs';
import Ruler from 'lucide-react/dist/esm/icons/ruler.mjs';
import Activity from 'lucide-react/dist/esm/icons/activity.mjs';

// SegmentedControl is fully controlled: `value` and `onChange` are both
// required, as is `ariaLabel` (the control renders no visible label of its own).
// These cards pass a fixed value and a no-op handler, which is what a static
// render wants. Each option is {value, label, icon?, ariaLabel?}.
const noop = () => {};

/** The canonical use: switching between mutually-exclusive ranges. */
export function Default() {
  return (
    <SegmentedControl
      ariaLabel="Time range"
      value="week"
      onChange={noop}
      options={[
        { value: 'week', label: 'Week' },
        { value: 'month', label: 'Month' },
        { value: 'year', label: 'Year' },
      ]}
    />
  );
}

/** The selection axis: the same control with each segment active. */
export function SelectionStates() {
  return (
    <div className="flex flex-col items-start gap-3">
      {(['week', 'month', 'year'] as const).map((active) => (
        <SegmentedControl
          key={active}
          ariaLabel={`Time range, ${active} selected`}
          value={active}
          onChange={noop}
          options={[
            { value: 'week', label: 'Week' },
            { value: 'month', label: 'Month' },
            { value: 'year', label: 'Year' },
          ]}
        />
      ))}
    </div>
  );
}

/** Options take a leading icon. */
export function WithIcons() {
  return (
    <SegmentedControl
      ariaLabel="Chart metric"
      value="distance"
      onChange={noop}
      options={[
        { value: 'distance', label: 'Distance', icon: Ruler },
        { value: 'pace', label: 'Pace', icon: Activity },
        { value: 'calendar', label: 'Calendar', icon: CalendarDays },
      ]}
    />
  );
}

/** Sizes, plus the whole-control disabled state. */
export function SizesAndDisabled() {
  const options = [
    { value: 'list', label: 'List' },
    { value: 'grid', label: 'Grid' },
  ];
  return (
    <div className="flex flex-col items-start gap-3">
      <SegmentedControl
        ariaLabel="View, small"
        size="sm"
        value="list"
        onChange={noop}
        options={options}
      />
      <SegmentedControl
        ariaLabel="View, medium"
        size="md"
        value="list"
        onChange={noop}
        options={options}
      />
      <SegmentedControl
        ariaLabel="View, disabled"
        value="grid"
        onChange={noop}
        options={options}
        disabled
      />
    </div>
  );
}
