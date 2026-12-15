import { Spinner } from '@workers/react-ui';

// Paired with its label in every cell: a bare ring is text-free and reads as an empty card.

/** The canonical use: an inline loading row. */
export function Default() {
  return (
    <div className="inline-flex items-center gap-2">
      <Spinner aria-label="Loading activities" />
      <span className="text-sm text-neutral-11">Loading activities…</span>
    </div>
  );
}

/** The primary variant axis: three sizes, shown against their labels. */
export function Sizes() {
  return (
    <div className="flex items-center gap-8">
      <div className="inline-flex items-center gap-2">
        <Spinner size="sm" aria-label="Small" />
        <span className="text-sm text-neutral-11">Small</span>
      </div>
      <div className="inline-flex items-center gap-2">
        <Spinner size="md" aria-label="Medium" />
        <span className="text-sm text-neutral-11">Medium</span>
      </div>
      <div className="inline-flex items-center gap-2">
        <Spinner size="lg" aria-label="Large" />
        <span className="text-sm text-neutral-11">Large</span>
      </div>
    </div>
  );
}

/** A block-level loading state, centred in the region it is filling. */
export function CenteredBlock() {
  return (
    <div className="flex h-24 w-full max-w-sm flex-col items-center justify-center gap-3 rounded-surface border border-border-structural bg-surface-page">
      <Spinner size="lg" aria-label="Generating report" />
      <span className="text-sm text-neutral-11">Generating your coaching report…</span>
    </div>
  );
}
