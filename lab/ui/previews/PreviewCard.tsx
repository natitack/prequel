import { PreviewCard } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
  minHeight: 320,
};

// The card body is the `preview` prop; the trigger is a real link, so it works without script.

const LINK = 'text-primary-11 hover:text-primary-12';

/** The canonical use: a footnote reference whose note shows on hover or focus. */
export function Footnote() {
  return (
    <p className="max-w-md pt-24 text-sm text-neutral-12">
      Workers start in under five milliseconds
      <sup>
        <PreviewCard
          href="#note"
          className={LINK}
          defaultOpen
          preview="Measured on a cold isolate, 2026-09-01; a warm one answers sooner."
        >
          1
        </PreviewCard>
      </sup>
      , which is why the gateway has no warm pool.
    </p>
  );
}

/** Closed: it reads as any other link until it is hovered or focused. */
export function Closed() {
  return (
    <p className="max-w-md text-sm text-neutral-12">
      See{' '}
      <PreviewCard
        href="#reference"
        className={LINK}
        preview="Kleppmann, M. (2017). Designing Data-Intensive Applications."
      >
        Kleppmann, 2017
      </PreviewCard>{' '}
      for the long account.
    </p>
  );
}
