import type { ComponentType } from 'react';
import { AppShell } from '@workers/react-ui';

// Deep per-icon imports, not `from 'lucide-react'` — the barrel is 4014
// modules and the preview compiler stalls on it. See lab/ui/README.md.
import Activity from 'lucide-react/dist/esm/icons/activity.mjs';
import HeartPulse from 'lucide-react/dist/esm/icons/heart-pulse.mjs';
import Settings from 'lucide-react/dist/esm/icons/settings.mjs';

const destinations = [
  {
    to: '/',
    label: 'Today',
    icon: HeartPulse as ComponentType<{ className?: string }>,
    exact: true,
  },
  { to: '/log', label: 'Log', icon: Activity as ComponentType<{ className?: string }> },
  { to: '/settings', label: 'Settings', icon: Settings as ComponentType<{ className?: string }> },
];

function Link({
  to,
  label,
  icon: Icon,
}: {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  exact?: boolean;
}) {
  return (
    <a href={to} className="flex items-center gap-2 px-3 py-2 text-sm">
      <Icon className="size-4" />
      {label}
    </a>
  );
}

/** `top`: the app bar above a flex row of nav rail + content. */
export function TopPlacement() {
  return (
    <AppShell
      appBarPlacement="top"
      destinations={destinations}
      railBrand={<span className="text-sm font-semibold">Example</span>}
      appBarBrand={<span className="text-base font-semibold">Dashboard</span>}
      appBarControls={<button className="px-2 text-sm">Refresh</button>}
      mobileNavZIndex="z-30"
      linkComponent={Link}
    >
      <div className="p-6 text-sm">Page content</div>
    </AppShell>
  );
}

/** `column`: the nav column beside a column of app bar + content. */
export function ColumnPlacement() {
  return (
    <AppShell
      appBarPlacement="column"
      destinations={destinations}
      railBrand={<span className="text-sm font-semibold">Example</span>}
      appBarBrand={<span className="text-base font-semibold">Notes</span>}
      linkComponent={Link}
    >
      <div className="p-6 text-sm">Page content</div>
    </AppShell>
  );
}

/** `appBarVisibility: 'always'` keeps the app bar visible on desktop too. */
export function ColumnAlwaysVisible() {
  return (
    <AppShell
      appBarPlacement="column"
      destinations={destinations}
      railBrand={<span className="text-sm font-semibold">Example</span>}
      appBarBrand={<span className="text-base font-semibold">Notes</span>}
      appBarVisibility="always"
      bannerSlot={<div className="bg-warning-3 p-2 text-sm">Reconnecting…</div>}
      linkComponent={Link}
    >
      <div className="p-6 text-sm">Page content</div>
    </AppShell>
  );
}
