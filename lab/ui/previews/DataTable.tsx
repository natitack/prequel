import { useState } from 'react';
import { Badge, DataTable, TextLink } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'column',
  minHeight: 700,
  audit: {
    ceiling:
      'TextColumns is prose in every cell on purpose: a summary cell wraps inside its ' +
      'column rather than truncating, so those records are taller than one line. The ' +
      'other stories hold the single-line ceiling.',
  },
};

// Sortable table. `mobile` picks a presentation: 'summary' (the default: one tappable row per
// record, the rest on expand), 'cards', or 'scroll' (horizontal scroll, no card view).
// `role` ('primary' | 'secondary' | 'detail') ranks importance; width never drops a column.
// `render` returns a cell's node; `accessor` gives the sort value for non-text cells.
// This component is full width, so this file's `meta` pins layout:'column'.

interface Session {
  day: string;
  session: string;
  distance: number;
  pace: string;
  status: 'Synced' | 'Pending' | 'Failed';
}

const SESSIONS: Session[] = [
  { day: 'Monday', session: 'Easy', distance: 8.2, pace: '5:48 /km', status: 'Synced' },
  { day: 'Wednesday', session: 'Intervals', distance: 10.1, pace: '4:31 /km', status: 'Synced' },
  { day: 'Friday', session: 'Recovery', distance: 5.0, pace: '6:12 /km', status: 'Pending' },
  { day: 'Saturday', session: 'Long', distance: 21.4, pace: '5:22 /km', status: 'Failed' },
];

const COLUMNS = [
  { key: 'day', header: 'Day', sortable: true },
  { key: 'session', header: 'Session', sortable: true },
  {
    key: 'distance',
    header: 'Distance',
    sortable: true,
    accessor: (r: Session) => r.distance,
    render: (r: Session) => <span className="tabular-nums">{r.distance.toFixed(1)} km</span>,
  },
  {
    key: 'pace',
    header: 'Pace',
    render: (r: Session) => <span className="tabular-nums">{r.pace}</span>,
  },
];

const TONE = { Synced: 'accent', Pending: 'warning', Failed: 'error' } as const;

/** The canonical use: sortable columns with custom-rendered cells. */
export function Default() {
  return <DataTable data={SESSIONS} columns={COLUMNS} />;
}

/** `mobile="cards"` pinned, since the default `summary` would hide it from screenshots. */
export function Cards() {
  return <DataTable data={SESSIONS} columns={COLUMNS} mobile="cards" />;
}

/** A `render` column returning a component — here a status Badge. */
export function WithRenderedCells() {
  const columns = [
    ...COLUMNS,
    {
      key: 'status',
      header: 'Status',
      render: (r: Session) => (
        <Badge variant="dot" color={TONE[r.status]}>
          {r.status}
        </Badge>
      ),
    },
  ];
  return <DataTable data={SESSIONS} columns={columns} />;
}

/** The `inline`-density TextLink in a dense table cell — underlined at rest,
 * selectable, no touch-target floor. */
export function InlineLinks() {
  const columns = [
    {
      key: 'activity',
      header: 'Activity',
      sortable: true,
      render: (r: Session) => (
        <TextLink density="inline" href="#">
          {r.session}
        </TextLink>
      ),
    },
    ...COLUMNS.slice(1),
  ];
  return <DataTable data={SESSIONS} columns={columns} />;
}

/** Rows that open: each is a click target and a keyboard stop (Tab, then Enter
 * or Space), named by `rowLabel`. The link in a cell keeps its own click. */
export function ClickableRows() {
  const [opened, setOpened] = useState<string | null>(null);
  const columns = [
    ...COLUMNS,
    {
      key: 'notes',
      header: 'Notes',
      render: (r: Session) => (
        <TextLink density="inline" href="#">
          {r.session} notes
        </TextLink>
      ),
    },
  ];
  return (
    <div className="flex flex-col gap-2">
      <DataTable
        data={SESSIONS}
        columns={columns}
        onRowClick={(r) => setOpened(r.day)}
        rowLabel={(r) => `Open ${r.day}'s ${r.session.toLowerCase()} session`}
      />
      <p role="status" className="text-sm text-neutral-11">
        {opened === null ? 'No session opened' : `Opened ${opened}`}
      </p>
    </div>
  );
}

interface Forecast {
  horizon: string;
  segment: string;
  forecast: string;
  note: string;
}

const FORECASTS: Forecast[] = [
  {
    horizon: '4Q26',
    segment: 'Conventional DRAM',
    forecast: '+10–15% QoQ',
    note: 'Deceleration from +13–18% in 3Q26; pace moderating',
  },
  { horizon: '4Q26', segment: 'NAND / enterprise SSD', forecast: '+15–20% QoQ', note: '' },
  { horizon: '2026', segment: 'HBM', forecast: '+121% YoY (blended ASP)', note: 'Supply-led' },
  {
    horizon: '2027',
    segment: 'Mobile / graphics / consumer DRAM',
    forecast: 'Up, slower than 2026',
    note: 'Capacity moves to HBM',
  },
  {
    horizon: '2H27 onward',
    segment: 'NAND Flash',
    forecast: 'Turns to surplus',
    note: 'New fabs online',
  },
];

/** What a chat assistant hands over: every column text, sortable, with no roles. */
export function TextColumns() {
  const columns = (['horizon', 'segment', 'forecast', 'note'] as const).map((key) => ({
    key,
    header: key.charAt(0).toUpperCase() + key.slice(1),
    sortable: true,
    accessor: (r: Forecast) => r[key],
  }));
  return <DataTable data={FORECASTS} columns={columns} />;
}

/** The loading state, before any rows arrive. */
export function Loading() {
  return <DataTable data={[]} columns={COLUMNS} loading />;
}

/** The empty state, for a query that legitimately returned nothing. */
export function Empty() {
  return (
    <DataTable
      data={[]}
      columns={COLUMNS}
      emptyState={
        <div className="flex flex-col items-center gap-1 py-6">
          <p className="text-sm font-medium text-neutral-12">No activities this week</p>
          <p className="text-xs text-neutral-11">Sessions appear here once your provider syncs.</p>
        </div>
      }
    />
  );
}
