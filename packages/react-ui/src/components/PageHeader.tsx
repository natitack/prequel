/**
 * A page's one `<h1>`, with an optional summary line and page-wide controls at the trailing edge.
 * Below `sm` the controls wrap under the title rather than squeezing it.
 */

import type { ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '../lib/cn';

export const pageHeaderVariants = cva('flex flex-wrap items-end justify-between gap-x-4 gap-y-2');

export const pageHeaderTitleVariants = cva(
  'break-words text-xl font-semibold tracking-tight text-neutral-12'
);

export interface PageHeaderProps {
  title: ReactNode;
  summary?: ReactNode;
  actions?: ReactNode;
  titleClassName?: string;
  className?: string;
}

export function PageHeader({
  title,
  summary,
  actions,
  titleClassName,
  className,
}: PageHeaderProps) {
  return (
    <header className={cn(pageHeaderVariants(), className)}>
      <div className="min-w-0">
        <h1 className={cn(pageHeaderTitleVariants(), titleClassName)}>{title}</h1>
        {summary !== undefined && <p className="mt-1 text-sm text-neutral-11">{summary}</p>}
      </div>
      {actions !== undefined && (
        <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>
      )}
    </header>
  );
}
