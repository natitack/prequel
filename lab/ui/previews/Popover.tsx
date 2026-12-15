import { Button, Popover } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
  minHeight: 600,
};

// Popover takes its overlay body as the `content` prop and its trigger as
// `children` — not two subcomponents. `defaultOpen` is what makes the open state
// renderable in a screenshot. It portals out and is positioned against the
// trigger, so this file's `meta` pins layout:'single'.

/** The canonical use: extra detail hung off a trigger, shown open. */
export function Default() {
  return (
    <Popover
      defaultOpen
      content={
        <div className="flex max-w-xs flex-col gap-2">
          <p className="text-sm font-semibold text-neutral-12">Training load</p>
          <p className="text-sm text-neutral-11">
            The rolling sum of session duration weighted by heart-rate zone. Higher is not better —
            it should rise gradually.
          </p>
        </div>
      }
    >
      <Button variant="outline" color="neutral" size="sm">
        What is this?
      </Button>
    </Popover>
  );
}

/** `position` picks the side it opens on. */
export function Positioned() {
  return (
    <Popover
      defaultOpen
      position="right"
      content={<p className="text-sm text-neutral-12">Opens to the right of its trigger.</p>}
    >
      <Button variant="outline" color="neutral" size="sm">
        position=&quot;right&quot;
      </Button>
    </Popover>
  );
}

/** Popovers can hold interactive content, unlike a tooltip. */
export function WithActions() {
  return (
    <Popover
      defaultOpen
      content={
        <div className="flex max-w-xs flex-col gap-3">
          <p className="text-sm text-neutral-12">Share this report with your coach?</p>
          <div className="flex items-center gap-2">
            <Button variant="solid" color="accent" size="sm">
              Share
            </Button>
            <Button variant="ghost" color="neutral" size="sm">
              Cancel
            </Button>
          </div>
        </div>
      }
    >
      <Button variant="solid" color="accent" size="sm">
        Share
      </Button>
    </Popover>
  );
}

/** Closed — the trigger alone, which is how it renders before interaction. */
export function Closed() {
  return (
    <Popover content={<p className="text-sm text-neutral-12">Hidden until opened.</p>}>
      <Button variant="outline" color="neutral" size="sm">
        Details
      </Button>
    </Popover>
  );
}
