/**
 * A boxed `Collapsible` whose closed face says what is inside: a label, icon, badge and a
 * one-line preview. `nested` drops the box, for a card drawn inside another one.
 */

import type { ComponentType, ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { Collapsible } from './Collapsible';
import { cn } from '../lib/cn';

export const disclosureCardVariants = cva('min-w-0', {
  variants: {
    nested: {
      // Nested, the outer card's box and its list's indent are the frame.
      false: 'rounded-surface border border-border-structural bg-surface-chrome px-3',
      true: '',
    },
  },
  defaultVariants: { nested: false },
});

export interface DisclosureCardProps {
  label: ReactNode;
  icon?: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  badge?: ReactNode;
  /** One line of the panel, drawn while closed. Clipped, so it must not be the only source. */
  preview?: string;
  previewMono?: boolean;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  nested?: boolean;
  children: ReactNode;
  className?: string;
}

export function DisclosureCard({
  label,
  icon: Icon,
  badge,
  preview,
  previewMono = false,
  defaultOpen,
  open,
  onOpenChange,
  nested = false,
  children,
  className,
}: DisclosureCardProps) {
  return (
    <div className={cn(disclosureCardVariants({ nested }), className)}>
      <Collapsible defaultOpen={defaultOpen} open={open} onOpenChange={onOpenChange}>
        <Collapsible.Trigger chevron className="w-full flex-wrap gap-y-0 py-2 text-left">
          {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden />}
          <span className="min-w-0 flex-1 break-words">{label}</span>
          {badge}
          {preview !== undefined && preview !== '' && (
            <span
              aria-hidden
              data-testid="disclosure-preview"
              className={cn(
                // Indented to the label: the chevron, and the icon when there is one.
                Icon ? 'ps-12' : 'ps-6',
                'w-full truncate text-xs font-normal text-neutral-11 group-data-[panel-open]:hidden',
                previewMono && 'font-mono'
              )}
            >
              {preview}
            </span>
          )}
        </Collapsible.Trigger>
        <Collapsible.Content>{children}</Collapsible.Content>
      </Collapsible>
    </div>
  );
}
