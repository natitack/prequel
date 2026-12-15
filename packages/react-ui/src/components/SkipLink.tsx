/**
 * The first focusable element of a page: a link to the main region, off screen until focused.
 * `SidebarShell` renders its own; an app with another shell renders this once, first.
 */

import type { ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '../lib/cn';

// Parked above the page at full size, not `sr-only` (a 1px target). The translate follows focus.
export const skipLinkVariants = cva([
  'absolute start-3 top-3 z-50 inline-flex min-h-11 items-center px-3',
  'rounded-control bg-primary-9 font-sans text-sm font-medium text-primary-foreground',
  '-translate-y-[200%] focus:translate-y-0',
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
]);

export interface SkipLinkProps {
  /** The id of the region to skip to. Default `main`. */
  targetId?: string;
  children?: ReactNode;
  className?: string;
}

export function SkipLink({
  targetId = 'main',
  children = 'Skip to content',
  className,
}: SkipLinkProps) {
  return (
    <a href={`#${targetId}`} className={cn(skipLinkVariants(), className)}>
      {children}
    </a>
  );
}
