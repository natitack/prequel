import { useState } from 'react';
import { Button, IconButton, PaneToggle, SidebarShell } from '@workers/react-ui';

// Deep per-icon imports, not `from 'lucide-react'` — see lab/ui/README.md.
import Menu from 'lucide-react/dist/esm/icons/menu.mjs';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
  minHeight: 700,
  audit: {
    landmark:
      'SidebarShell IS a page shell: it owns the one <main> and the skip link, ' +
      'which is what lets the screens inside it render neither',
  },
};

// A single-screen frame: a sidebar beside one main column. At `lg` and up the
// sidebar is a rail; below it the same node is shown in a Drawer, so use the
// width selector — the two stories only differ below `lg`.
const noop = () => {};

function Sidebar() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <Button variant="solid" color="accent" fullWidth>
        New chat
      </Button>
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
        {['Deload week plan', 'Sleep and resting heart rate', 'Marathon taper'].map((label) => (
          <Button key={label} variant="ghost" color="neutral" fullWidth className="justify-start">
            <span className="truncate">{label}</span>
          </Button>
        ))}
      </div>
    </div>
  );
}

function MainColumn() {
  return (
    <>
      <header className="flex items-center gap-2 border-b border-border-structural px-2 py-2 lg:px-4">
        <IconButton
          label="Open conversations"
          icon={Menu}
          variant="ghost"
          color="neutral"
          className="lg:hidden"
        />
        <h1 className="min-w-0 truncate text-base font-semibold text-neutral-12">
          Deload week plan
        </h1>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <p className="max-w-prose text-sm text-neutral-11">
          Only this column scrolls. The frame is the viewport, so the header above and the composer
          below never leave the screen.
        </p>
      </div>
      <div className="border-t border-border-structural p-3 text-sm text-neutral-11">Composer</div>
    </>
  );
}

/** The canonical use: the rail at `lg`, a menu button standing in for it below. */
export function Default() {
  return (
    <SidebarShell
      sidebar={<Sidebar />}
      sidebarLabel="Conversations"
      sidebarOpen={false}
      onSidebarOpenChange={noop}
    >
      <MainColumn />
    </SidebarShell>
  );
}

/** Below `lg`, `sidebarOpen` shows the same sidebar in a drawer. */
export function SidebarOpen() {
  return (
    <SidebarShell
      sidebar={<Sidebar />}
      sidebarLabel="Conversations"
      sidebarOpen
      onSidebarOpenChange={noop}
    >
      <MainColumn />
    </SidebarShell>
  );
}

/**
 * `onCollapsedChange` gives the rail a header row with the one collapse
 * control; `sidebarHeader` draws the product's own name beside it, and in the
 * drawer's row too. The row never draws `sidebarLabel` itself — the rail's
 * `aria-label` is already its name —
 * so this row is the same shape a docked pane's header is. Collapse it: the
 * rail is unmounted, not narrowed to a strip of glyphs, and the main column's
 * own control brings it back.
 */
export function Collapsible() {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <SidebarShell
      sidebar={<Sidebar />}
      sidebarLabel="Conversations"
      sidebarOpen={false}
      onSidebarOpenChange={noop}
      collapsed={collapsed}
      onCollapsedChange={setCollapsed}
      sidebarHeader={<span className="block truncate font-semibold text-neutral-12">Chat</span>}
    >
      <header className="flex items-center gap-2 border-b border-border-structural px-2 py-2 lg:px-4">
        {collapsed && (
          <PaneToggle
            side="start"
            expanded={false}
            paneLabel="Conversations"
            onExpandedChange={(next) => setCollapsed(!next)}
          />
        )}
        <h1 className="min-w-0 truncate text-base font-semibold text-neutral-12">
          Deload week plan
        </h1>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <p className="max-w-prose text-sm text-neutral-11">
          With the rail gone, the thread has the whole width — and the control that brings it back
          lives in this column&rsquo;s header.
        </p>
      </div>
    </SidebarShell>
  );
}

/** The collapsed rail at `lg`: nothing where it was, and one control to show it again. */
export function RailCollapsed() {
  return (
    <SidebarShell
      sidebar={<Sidebar />}
      sidebarLabel="Conversations"
      sidebarOpen={false}
      onSidebarOpenChange={noop}
      collapsed
      onCollapsedChange={noop}
    >
      <header className="flex items-center gap-2 border-b border-border-structural px-2 py-2 lg:px-4">
        <PaneToggle
          side="start"
          expanded={false}
          paneLabel="Conversations"
          onExpandedChange={noop}
        />
        <h1 className="min-w-0 truncate text-base font-semibold text-neutral-12">
          Deload week plan
        </h1>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <p className="max-w-prose text-sm text-neutral-11">
          Below `lg` this is the drawer presentation, where `collapsed` has no effect at all.
        </p>
      </div>
    </SidebarShell>
  );
}
