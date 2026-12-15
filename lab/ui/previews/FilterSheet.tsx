import { Button, FilterSheet } from '@workers/react-ui';
import CalendarRange from 'lucide-react/dist/esm/icons/calendar-range.mjs';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
  primaryStory: 'Open',
};

const PRESETS = ['Last 7 days', 'Last 30 days', 'Last 90 days', 'This year', 'Custom'];

function RangeOptions() {
  return (
    <div className="flex flex-col">
      {PRESETS.map((preset, i) => (
        <button
          key={preset}
          type="button"
          aria-pressed={i === 1}
          className={
            i === 1
              ? 'flex min-h-11 items-center rounded-control bg-surface-control px-3 text-left text-base text-neutral-12'
              : 'flex min-h-11 items-center rounded-control px-3 text-left text-base text-neutral-11'
          }
        >
          {preset}
        </button>
      ))}
    </div>
  );
}

/**
 * The canonical use: one trigger stating the current range in words. Below md
 * it opens a BottomSheet within thumb reach; at md and above, a Popover
 * anchored to the same trigger.
 */
export function Default() {
  return (
    <FilterSheet title="Date range" content={<RangeOptions />}>
      <Button
        size="sm"
        variant="outline"
        color="neutral"
        leftIcon={<CalendarRange className="h-4 w-4" aria-hidden />}
      >
        Jul 2 – Aug 1
      </Button>
    </FilterSheet>
  );
}

/** Open, so the panel is visible in a static render. */
export function Open() {
  return (
    <FilterSheet title="Date range" content={<RangeOptions />} open>
      <Button size="sm" variant="outline" color="neutral">
        Last 30 days
      </Button>
    </FilterSheet>
  );
}

/**
 * `breakpoint` moves the switch. Use it when the trigger sits in a column that
 * is narrow long after the viewport stops being.
 */
export function Breakpoint() {
  return (
    <div className="flex items-center gap-3">
      <FilterSheet title="Date range" content={<RangeOptions />} breakpoint="lg">
        <Button size="sm" variant="outline" color="neutral">
          Popover only at lg
        </Button>
      </FilterSheet>
      <FilterSheet title="Date range" content={<RangeOptions />} breakpoint="sm">
        <Button size="sm" variant="outline" color="neutral">
          Popover from sm
        </Button>
      </FilterSheet>
    </div>
  );
}
