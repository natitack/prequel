/**
 * The bar a list shows while a selection is live. `count === 0` with no `status` renders nothing.
 */

import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { cva } from 'class-variance-authority';
import { IconButton } from './IconButton';
import { cn } from '../lib/cn';

export const selectionToolbarVariants = cva(
  'flex flex-wrap items-center gap-2 rounded-surface border border-primary-6 bg-primary-2 p-2'
);

export const selectionToolbarCountVariants = cva('grow text-sm font-semibold text-primary-12');

export const selectionToolbarHintVariants = cva('shrink-0 text-xs text-neutral-11');

export const selectionToolbarActionsVariants = cva(
  'ms-auto flex flex-wrap items-center justify-end gap-2'
);

export interface SelectionToolbarProps {
  count: number;
  /**
   * Singular and plural nouns for the count line, e.g. `['exercise', 'exercises']`.
   */
  noun?: readonly [singular: string, plural: string];
  /** Replaces the count line for a mode that is not counting, such as reordering. */
  status?: ReactNode;
  hint?: ReactNode;
  onCancel: () => void;
  cancelLabel?: string;
  actions?: ReactNode;
  label?: string;
  className?: string;
}

export function SelectionToolbar({
  count,
  noun = ['item', 'items'],
  status,
  hint,
  onCancel,
  cancelLabel = 'Cancel selection',
  actions,
  label = 'Selection',
  className,
}: SelectionToolbarProps) {
  if (count === 0 && status === undefined) return null;

  const [singular, plural] = noun;

  return (
    <div role="group" aria-label={label} className={cn(selectionToolbarVariants(), className)}>
      {/* `grow`, not `flex-1`: a zero basis never wraps, so the count would draw over the hint. */}
      <div
        data-selection-status=""
        className="flex min-w-0 grow flex-wrap items-center gap-x-2 gap-y-0.5"
      >
        {/* First in the row, where a thumb expects the way out of a mode. */}
        <IconButton label={cancelLabel} icon={X} variant="ghost" onClick={onCancel} />
        {/* Polite, not assertive: a count change is worth announcing, not an interruption. */}
        <span className={cn(selectionToolbarCountVariants())} aria-live="polite">
          {status !== undefined ? status : `${count} ${count === 1 ? singular : plural} selected`}
        </span>
        {hint !== undefined && <span className={cn(selectionToolbarHintVariants())}>{hint}</span>}
      </div>

      {actions !== undefined && (
        <div data-selection-actions="" className={cn(selectionToolbarActionsVariants())}>
          {actions}
        </div>
      )}
    </div>
  );
}
