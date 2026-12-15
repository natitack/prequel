/**
 * An `IconButton` that copies `text` and shows "Copied" beside it for two seconds, as a polite
 * status. Without a Clipboard API, or on a refused write, nothing changes.
 */

import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { IconButton, type IconButtonSize } from './IconButton';
import { cn } from '../lib/cn';

const COPIED_MS = 2000;

export interface CopyButtonProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  /** Which side of the button the word is drawn on: `before` suits a right-aligned bar. */
  statusPosition?: 'before' | 'after';
  size?: IconButtonSize;
  className?: string;
}

export function CopyButton({
  text,
  label = 'Copy',
  copiedLabel = 'Copied',
  statusPosition = 'before',
  size = 'sm',
  className,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(timer.current);
    };
  }, []);

  const copy = () => {
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
    if (typeof clipboard?.writeText !== 'function') return;
    clipboard.writeText(text).then(
      () => {
        if (!mounted.current) return;
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), COPIED_MS);
      },
      () => {}
    );
  };

  // The live region stays mounted: one made in the same commit as its text is not read.
  const status = (
    <span role="status" aria-live="polite" className="text-xs text-neutral-11">
      {copied ? copiedLabel : null}
    </span>
  );

  return (
    <span
      data-copied={copied ? '' : undefined}
      className={cn('inline-flex items-center gap-2', className)}
    >
      {statusPosition === 'before' && status}
      <IconButton
        label={label}
        icon={copied ? Check : Copy}
        size={size}
        variant="ghost"
        color="neutral"
        onClick={copy}
      />
      {statusPosition === 'after' && status}
    </span>
  );
}
