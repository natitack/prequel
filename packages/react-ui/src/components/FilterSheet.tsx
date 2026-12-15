/**
 * One trigger, two presentations: a `BottomSheet` below `md`, a `Popover` at or above it.
 * Known gap: the popover trigger is announced twice (see docs/README.md "Known gaps").
 */

import { type ReactNode, useState } from 'react';
import { cva } from 'class-variance-authority';
import { BottomSheet } from './BottomSheet';
import { Popover } from './Popover';
import { useBreakpoint, type Breakpoint } from '../hooks/useBreakpoint';
import { cn } from '../lib/cn';

export const filterSheetPanelVariants = cva('w-64 max-w-[calc(100vw-2rem)] font-sans');

export interface FilterSheetProps {
  /** The focusable trigger; the open click bubbles from it, as in `Popover`. */
  children: ReactNode;
  content: ReactNode;
  /** Panel title, required: the `BottomSheet`'s accessible name (WCAG 4.1.2). */
  title: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  breakpoint?: Breakpoint;
  side?: 'top' | 'bottom' | 'left' | 'right';
  align?: 'start' | 'center' | 'end';
  className?: string;
}

export function FilterSheet({
  children,
  content,
  title,
  open,
  onOpenChange,
  breakpoint = 'md',
  side = 'bottom',
  align = 'start',
  className,
}: FilterSheetProps) {
  const isDesktop = useBreakpoint(breakpoint);
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isOpen = open ?? uncontrolledOpen;

  const setOpen = (next: boolean) => {
    if (open === undefined) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };

  if (isDesktop) {
    return (
      <Popover
        isOpen={isOpen}
        onOpenChange={setOpen}
        position={side}
        align={align}
        content={<div className={cn(filterSheetPanelVariants(), className)}>{content}</div>}
      >
        {children}
      </Popover>
    );
  }

  return (
    <>
      {/* `inline-block` shrinks the wrapper to its child. No role: the child is the control. */}
      <div className="relative inline-block" onClick={() => setOpen(true)}>
        {children}
      </div>
      <BottomSheet
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        title={title}
        className={className}
      >
        {content}
      </BottomSheet>
    </>
  );
}
