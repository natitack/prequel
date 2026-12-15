import { useState } from 'react';
import { PaneHeader, PaneToggle, SidePanel, useSidePanelDocked } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'column',
  minHeight: 420,
};

// A panel beside a main column: docked into the page at `lg` and up, where
// the column gives way to it; an end-side Drawer below. The header draws its
// opener only while the panel is not docked, and focus moves between the two.

function Frame({ initiallyOpen }: { initiallyOpen: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  const docked = useSidePanelDocked();
  return (
    <div className="flex h-96 w-full overflow-hidden rounded-surface border border-border-structural">
      <div className="flex min-w-0 flex-1 flex-col">
        <PaneHeader
          level={1}
          title="Sourdough hydration maths"
          trailing={
            !(docked && open) && (
              <PaneToggle
                side="end"
                expanded={false}
                paneLabel="Details"
                onExpandedChange={setOpen}
              />
            )
          }
        />
        <p className="p-4 text-sm text-neutral-11">
          The main column. With the panel docked, it narrows rather than being covered.
        </p>
      </div>
      <SidePanel open={open} onOpenChange={setOpen} title="Details">
        <p className="text-sm text-neutral-11">What the column shows, in more detail.</p>
      </SidePanel>
    </div>
  );
}

/** Open: docked beside the column at `lg`, its hide control in its own header; a drawer below. */
export function Open() {
  return <Frame initiallyOpen />;
}

/** Closed: the column has the whole width, and the header's opener brings the panel back. */
export function Closed() {
  return <Frame initiallyOpen={false} />;
}
