/**
 * One KPI tile: a label, a large figure and an optional context line, laid out by `StatGrid`.
 * A missing measurement shows an em dash, never `0`: zero is a real, alarming reading.
 */
import type { ReactNode } from 'react';
import { Card } from './Card';

export interface StatTileProps {
  label: string;
  /** The figure, already formatted, e.g. "4:52 /km" — or "—" when unmeasured. */
  value: string;
  sub?: string;
  children?: ReactNode;
}

export function StatTile({ label, value, sub, children }: StatTileProps) {
  return (
    <Card size="sm">
      <div className="text-xs font-semibold uppercase tracking-wider text-neutral-11">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-neutral-12">{value}</div>
      {sub !== undefined && sub !== '' && (
        <div className="mt-0.5 text-sm tabular-nums text-neutral-11">{sub}</div>
      )}
      {children}
    </Card>
  );
}
