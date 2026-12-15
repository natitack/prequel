/**
 * A run of equal cells, oldest first. A `null` cell was never measured, so it is drawn hollow.
 */

import { cva } from 'class-variance-authority';
import { cn } from '../lib/cn';

export const historyStripVariants = cva('flex h-5 w-full min-w-0 items-stretch gap-px');

export const historyStripCellVariants = cva('min-w-0.5 flex-1', {
  variants: {
    tone: {
      ok: 'bg-neutral-6',
      warn: 'bg-warning-9',
      bad: 'bg-destructive-9',
      none: 'ring-1 ring-inset ring-border-structural',
    },
  },
});

export type HistoryStripTone = 'ok' | 'warn' | 'bad';

export interface HistoryStripCell {
  key: string;
  label: string;
  tone: HistoryStripTone | null;
}

export interface HistoryStripProps {
  cells: readonly HistoryStripCell[];
  label: string;
  className?: string;
}

export function HistoryStrip({ cells, label, className }: HistoryStripProps) {
  return (
    <div role="img" aria-label={label} className={cn(historyStripVariants(), className)}>
      {cells.map((cell) => (
        <span
          key={cell.key}
          title={cell.label}
          data-tone={cell.tone ?? 'none'}
          className={historyStripCellVariants({ tone: cell.tone ?? 'none' })}
        />
      ))}
    </div>
  );
}
