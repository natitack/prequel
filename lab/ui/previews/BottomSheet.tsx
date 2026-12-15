import { Badge, Button, BottomSheet } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
  minHeight: 700,
};

// Mobile slide-up sheet with swipe-to-dismiss. Its props differ from Dialog's: `isOpen` and
// `onClose`, and `title` is a string, not a Header subcomponent. It portals out, so this
// file's `meta` pins layout:'single'.
const noop = () => {};

/** The canonical use: an action sheet anchored to the bottom of the viewport. */
export function Default() {
  return (
    <BottomSheet isOpen onClose={noop} title="Morning run">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm text-neutral-11">Distance</span>
          <span className="text-sm tabular-nums text-neutral-12">8.2 km</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm text-neutral-11">Average pace</span>
          <span className="text-sm tabular-nums text-neutral-12">5:12 /km</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm text-neutral-11">Status</span>
          <Badge variant="dot" color="info">
            Synced
          </Badge>
        </div>
        <Button variant="solid" color="accent" fullWidth>
          View full activity
        </Button>
      </div>
    </BottomSheet>
  );
}

/** A list of choices — the other common sheet shape. */
export function OptionList() {
  return (
    <BottomSheet isOpen onClose={noop} title="Export as">
      <div className="flex flex-col gap-2">
        {['PDF report', 'CSV — raw activities', 'CSV — daily summary'].map((label) => (
          <Button key={label} variant="ghost" color="neutral" fullWidth>
            {label}
          </Button>
        ))}
      </div>
    </BottomSheet>
  );
}

const ACTIVITIES = [
  'Morning run — 8.2 km',
  'Trail run — 21.4 km',
  'Cycle commute — 12.0 km',
  'Easy run — 6.4 km',
  'Intervals — 10.1 km',
  'Recovery jog — 5.0 km',
  'Long run — 24.8 km',
];

/**
 * `maxHeight` (a percent of the screen height) caps the sheet. The body takes what the header
 * leaves and scrolls, and its last row clears the home indicator.
 */
export function CappedHeight() {
  return (
    <BottomSheet isOpen onClose={noop} title="Choose an activity" maxHeight={40}>
      <div className="flex flex-col gap-2">
        {[1, 2, 3].flatMap((week) =>
          ACTIVITIES.map((label) => (
            <div
              key={`${week}-${label}`}
              className="border-b border-border-structural py-2 text-sm text-neutral-12"
            >
              Week {week} · {label}
            </div>
          ))
        )}
      </div>
    </BottomSheet>
  );
}
