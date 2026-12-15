import { PageContainer } from '@workers/react-ui';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  audit: {
    landmark:
      'two stories demonstrate the `as` prop, which is the ONE legitimate way a ' +
      'subject renders a <main> — a page shell is exactly who should pass it. ' +
      'The rule the audit enforces is for screens, which are the content inside',
  },
};

/** The canonical use: the page's content column. */
export function Default() {
  return (
    <PageContainer>
      <div className="rounded-surface border border-border-structural bg-surface-page p-4">
        <p className="text-sm text-neutral-12">Content, held off the viewport edge.</p>
      </div>
    </PageContainer>
  );
}

/** The primary variant axis: how wide the column is allowed to get. */
export function Sizes() {
  return (
    <div className="flex w-full flex-col gap-3 bg-surface-chrome py-3">
      {(['sm', 'md', 'lg', 'full'] as const).map((size) => (
        <PageContainer key={size} size={size}>
          <div className="flex items-center justify-between rounded-control bg-surface-control px-3 py-2">
            <span className="text-xs font-medium text-neutral-12">{size}</span>
            <span className="text-xs text-neutral-11">same gutter, different cap</span>
          </div>
        </PageContainer>
      ))}
    </div>
  );
}

/**
 * Why the gutter is shared: an app bar, a banner and the content column line up
 * because all three are the same container, not three matching strings.
 */
export function SharedGutter() {
  return (
    <div className="w-full bg-surface-chrome">
      <header className="border-b border-border-structural bg-surface-page">
        <PageContainer size="lg" className="flex items-center justify-between py-2.5">
          <span className="text-sm font-semibold text-neutral-12">Notes</span>
          <span className="text-xs text-neutral-11">Synced 9:42</span>
        </PageContainer>
      </header>
      <PageContainer size="lg" as="main" className="py-4">
        <div className="rounded-surface border border-border-structural bg-surface-page p-4">
          <p className="text-sm text-neutral-12">
            The bar above and this card start at exactly the same x.
          </p>
        </div>
      </PageContainer>
    </div>
  );
}

/** `as` puts the rhythm and the landmark on one element. */
export function Landmarks() {
  return (
    <div className="flex flex-col gap-2">
      <PageContainer as="main" className="rounded-control bg-surface-control py-2">
        <span className="text-xs text-neutral-12">as=&quot;main&quot;</span>
      </PageContainer>
      <PageContainer as="nav" className="rounded-control bg-surface-control py-2">
        <span className="text-xs text-neutral-12">as=&quot;nav&quot;</span>
      </PageContainer>
    </div>
  );
}
