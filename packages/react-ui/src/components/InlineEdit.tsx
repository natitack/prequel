/**
 * A name edited where it is drawn: the consumer swaps its text for this field while editing.
 * Enter commits and Escape cancels; a blank or unchanged value commits nothing.
 */

import { useEffect, useId, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { cn } from '../lib/cn';
import { IconButton } from './IconButton';
import { Input, type InputSize } from './Input';

export interface InlineEditProps {
  value: string;
  label: string;
  /** A changed, non-empty name, trimmed. The consumer closes the field when it is done. */
  onCommit: (next: string) => void;
  onClose: () => void;
  maxLength?: number;
  scale?: InputSize;
  /** Draw Save and Cancel beside the field; leaving the field then commits nothing. */
  actions?: boolean;
  busy?: boolean;
  /** What is selected as it opens: all of it, or a file's name up to its extension. */
  select?: 'all' | 'stem';
  /**
   * Why a draft cannot be taken, said under the field as it is typed; `null` when it can. Enter
   * commits nothing while there is one, and leaving the field then cancels.
   */
  validate?: (next: string) => string | null;
  className?: string;
}

/** Where a file's name stops before its extension; a leading dot is part of the name. */
const stemEnd = (name: string) => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? dot : name.length;
};

export function InlineEdit({
  value,
  label,
  onCommit,
  onClose,
  maxLength,
  scale = 'sm',
  actions = false,
  busy = false,
  select = 'all',
  validate,
  className,
}: InlineEditProps) {
  const [draft, setDraft] = useState(value);
  const field = useRef<HTMLInputElement>(null);
  const problemId = useId();
  const trimmed = draft.trim();
  const problem = trimmed === '' || trimmed === value.trim() ? null : (validate?.(trimmed) ?? null);

  // Selected once, as it opens: a later value is the consumer's, not a fresh start.
  const [opening] = useState(() => (select === 'stem' ? stemEnd(value) : null));
  useEffect(() => {
    field.current?.focus();
    if (opening === null) field.current?.select();
    else field.current?.setSelectionRange(0, opening);
  }, [opening]);

  const commit = () => {
    if (trimmed === '' || trimmed === value.trim()) onClose();
    else if (problem === null) onCommit(trimmed);
  };

  const row = (
    <div
      className={cn('flex min-w-0 flex-1 items-center gap-1', validate === undefined && className)}
    >
      <Input
        ref={field}
        scale={scale}
        aria-label={label}
        aria-describedby={problem === null ? undefined : problemId}
        aria-invalid={problem !== null || undefined}
        value={draft}
        maxLength={maxLength}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={actions ? undefined : problem === null ? commit : onClose}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== 'Escape') return;
          // Focus is about to move back to the opener, so the key must not act on it too.
          event.preventDefault();
          event.stopPropagation();
          if (event.key === 'Enter') commit();
          else onClose();
        }}
        className="min-w-0 flex-1"
      />
      {actions && (
        <>
          <IconButton size="sm" label="Save name" icon={Check} loading={busy} onClick={commit} />
          <IconButton
            size="sm"
            variant="ghost"
            color="neutral"
            label="Cancel"
            icon={X}
            onClick={onClose}
          />
        </>
      )}
    </div>
  );
  if (validate === undefined) return row;
  return (
    <div className={cn('flex min-w-0 flex-1 flex-col gap-1', className)}>
      {row}
      {problem !== null && (
        <p id={problemId} className="text-xs text-destructive-11">
          {problem}
        </p>
      )}
    </div>
  );
}
