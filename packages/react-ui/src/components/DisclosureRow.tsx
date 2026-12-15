/**
 * A section that is one line until asked for: its name, what it comes to, and a chevron. For what
 * a pane keeps to hand without giving it the pane's height.
 */

import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { cva } from 'class-variance-authority';
import { Collapsible } from './Collapsible';
import { cn } from '../lib/cn';

export const disclosureRowSummaryVariants = cva(
  'min-w-0 truncate text-xs font-normal tabular-nums',
  {
    variants: {
      tone: {
        neutral: 'text-neutral-11',
        warning: 'text-warning-11',
      },
    },
    defaultVariants: { tone: 'neutral' },
  }
);

export interface DisclosureRowProps {
  /** Names the section too, as a landmark. */
  title: string;
  summary?: ReactNode;
  tone?: 'neutral' | 'warning';
  defaultOpen?: boolean;
  heading?: 'h3' | 'h4';
  children: ReactNode;
  className?: string;
}

export function DisclosureRow({
  title,
  summary,
  tone = 'neutral',
  defaultOpen = false,
  heading: Heading = 'h3',
  children,
  className,
}: DisclosureRowProps) {
  return (
    <section aria-label={title} className={cn('flex min-w-0 flex-col', className)}>
      <Collapsible defaultOpen={defaultOpen}>
        <Heading>
          <Collapsible.Trigger className="group w-full text-start font-semibold text-neutral-12 hover:text-neutral-12">
            <span className="shrink-0">{title}</span>
            <span className="min-w-0 flex-1" />
            {summary !== undefined && (
              <span className={disclosureRowSummaryVariants({ tone })}>{summary}</span>
            )}
            <ChevronRight
              aria-hidden
              className="size-4 shrink-0 text-neutral-11 transition-transform group-data-[panel-open]:rotate-90"
            />
          </Collapsible.Trigger>
        </Heading>
        {/* Padded, so the panel's clipping leaves a control's focus ring whole. */}
        <Collapsible.Content className="-mx-1 px-1">
          <div className="pt-3 pb-1">{children}</div>
        </Collapsible.Content>
      </Collapsible>
    </section>
  );
}
