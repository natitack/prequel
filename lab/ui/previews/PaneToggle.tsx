import { useState } from 'react';
import { PaneToggle } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'column',
};

// The control that hides and shows a pane: an `IconButton` with `aria-expanded`, at every width.
// `rtl:-scale-x-100` mirrors the glyph that points at the docked edge.

/** Both edges, both states. Click one: the glyph and the name change together. */
export function Sides() {
  return (
    <div className="flex flex-col gap-4">
      {(['start', 'end'] as const).map((side) => (
        <div key={side} className="flex items-center gap-4">
          <span className="w-14 shrink-0 text-xs text-neutral-11">{side}</span>
          <Live side={side} initiallyExpanded />
          <Live side={side} initiallyExpanded={false} />
        </div>
      ))}
    </div>
  );
}

function Live({ side, initiallyExpanded }: { side: 'start' | 'end'; initiallyExpanded: boolean }) {
  const [expanded, setExpanded] = useState(initiallyExpanded);
  return (
    <div className="flex items-center gap-2 rounded-surface bg-surface-chrome px-2 py-1">
      <PaneToggle
        side={side}
        expanded={expanded}
        onExpandedChange={setExpanded}
        paneLabel="Conversations"
      />
      <span className="text-xs text-neutral-11">{expanded ? 'shown' : 'hidden'}</span>
    </div>
  );
}
