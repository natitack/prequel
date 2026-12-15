import { SkipLink } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'single', minHeight: 200 };

/** Off screen until it takes focus: press Tab inside the frame to bring it in. */
export function Default() {
  return (
    <div className="relative h-40 overflow-hidden rounded-surface border border-border-structural p-4">
      <SkipLink targetId="skip-link-preview-main" />
      <p className="pt-12 text-sm text-neutral-11">Navigation would sit here.</p>
      <div id="skip-link-preview-main" tabIndex={-1} className="text-sm text-neutral-12">
        The main region.
      </div>
    </div>
  );
}

/** Held on screen, to show what a keyboard user sees: a full-size target with its own wording. */
export function Shown() {
  return (
    <div className="relative h-24 rounded-surface border border-border-structural">
      <SkipLink targetId="skip-link-preview-thread" className="translate-y-0">
        Skip to conversation
      </SkipLink>
      <div id="skip-link-preview-thread" tabIndex={-1} />
    </div>
  );
}
