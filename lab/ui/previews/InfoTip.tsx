import { InfoTip, SectionCard } from '@workers/react-ui';

// The ⓘ beside a heading: a Popover, not a Tooltip, so its text is selectable on a phone.
// Caveats go here rather than under every chart, where they hide the numbers.

/** The canonical use: `SectionCard`'s `info` prop puts it beside the title. */
export function InSectionCard() {
  return (
    <SectionCard
      title="Queue wait"
      info="The longest wait between a job becoming eligible and reaching a runner, per 15-minute bucket."
    >
      <p className="text-sm text-neutral-11">The chart goes here.</p>
    </SectionCard>
  );
}

/** Standalone, beside any label. The popover's text stays selectable. */
export function Standalone() {
  return (
    <div className="flex items-center gap-1 text-sm text-neutral-12">
      Sync status
      <InfoTip label="About sync status">
        <p>The app cannot tell whether a device&apos;s sync is running.</p>
        <p className="font-mono">pnpm run stack:check</p>
      </InfoTip>
    </div>
  );
}
