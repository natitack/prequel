import { Button, SectionCard } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'column' };

/** A titled section of a page: the title is an `<h2>` unless `headingLevel` says otherwise. */
export function Default() {
  return (
    <SectionCard title="Pace" className="w-full max-w-md">
      <p className="text-sm text-neutral-11">Average pace per kilometre over the last 12 weeks.</p>
    </SectionCard>
  );
}

/** A description under the title and an action at the trailing edge. */
export function WithDescriptionAndAction() {
  return (
    <SectionCard
      title="Errors"
      description="Last 24 hours, newest first."
      action={
        <Button size="sm" variant="outline" color="neutral">
          Refresh
        </Button>
      }
      className="w-full max-w-md"
    >
      <p className="text-sm text-neutral-11">Nothing has failed.</p>
    </SectionCard>
  );
}

/** A long title wraps under the action instead of pushing it out. */
export function LongTitle() {
  return (
    <SectionCard
      title="Heart rate recovery in the two minutes after each interval"
      headingLevel={3}
      action={
        <Button size="sm" variant="ghost" color="neutral">
          Export
        </Button>
      }
      className="w-full max-w-xs"
    >
      <p className="text-sm text-neutral-11">Twelve intervals.</p>
    </SectionCard>
  );
}
