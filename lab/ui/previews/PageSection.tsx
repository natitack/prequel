import { PageSection } from '@workers/react-ui';

/** The canonical use: vertical rhythm around a block of content. */
export function Default() {
  return (
    <PageSection>
      <div className="rounded-surface border border-border-structural bg-surface-page p-4">
        <p className="text-sm text-neutral-12">A section with the default rhythm.</p>
      </div>
    </PageSection>
  );
}

/** Dashboards use `sm` to fit readings; marketing surfaces use `lg` to give one idea room. */
export function Sizes() {
  return (
    <div className="flex w-full flex-col gap-2">
      {(['none', 'sm', 'md', 'lg'] as const).map((size) => (
        <div key={size} className="rounded-control bg-surface-control">
          <PageSection size={size}>
            <div className="rounded-control bg-surface-page px-3 py-2">
              <span className="text-xs font-medium text-neutral-12">{size}</span>
            </div>
          </PageSection>
        </div>
      ))}
    </div>
  );
}

/** `as` renders the landmark directly, rather than nesting one in a spacer. */
export function Landmarks() {
  return (
    <PageSection as="section" size="sm" aria-label="Weekly summary">
      <p className="text-sm text-neutral-12">
        A real <code className="font-mono text-xs">&lt;section&gt;</code>, not a div wrapping one.
      </p>
    </PageSection>
  );
}
