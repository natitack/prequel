/**
 * Expandable section on Base UI, with keyboard interaction and animated open and close.
 */

import type { ReactNode, ComponentProps } from 'react';
import { Collapsible as BaseCollapsible } from '@base-ui/react/collapsible';
import { ChevronRight } from 'lucide-react';
import { cva } from 'class-variance-authority';
import { cn } from '../lib/cn';

export const collapsibleTriggerVariants = cva([
  // The 44px touch floor matches `Button` and `IconButton`; for a mouse from `md` the box is
  // the `text-sm` line box.
  'min-h-11 md:min-h-5 pointer-coarse:min-h-11',
  'flex items-center gap-2 text-sm font-sans font-medium text-neutral-11 hover:text-neutral-12',
  'transition-colors cursor-pointer',
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8 rounded-control',
]);

// The open and close height transition is pure CSS: it reads `--collapsible-panel-height`
// and the `data-starting-style` / `data-ending-style` attributes Base UI toggles.
export const collapsibleContentVariants = cva([
  'overflow-hidden font-sans',
  'transition-[height] duration-200 ease-out',
  'h-[var(--collapsible-panel-height)]',
  'data-[starting-style]:h-0 data-[ending-style]:h-0',
]);

interface CollapsibleTriggerProps {
  children: ReactNode;
  chevron?: boolean;
  className?: string;
}

interface CollapsibleContentProps {
  children: ReactNode;
  className?: string;
}

function CollapsibleTrigger({ children, chevron = false, className }: CollapsibleTriggerProps) {
  return (
    <BaseCollapsible.Trigger
      // `group` lets the chevron rotate on the open trigger, which carries `data-panel-open`.
      className={cn(collapsibleTriggerVariants(), chevron && 'group', className)}
    >
      {chevron && (
        <ChevronRight
          className="h-4 w-4 shrink-0 transition-transform group-data-[panel-open]:rotate-90"
          aria-hidden
        />
      )}
      {children}
    </BaseCollapsible.Trigger>
  );
}

function CollapsibleContent({ children, className }: CollapsibleContentProps) {
  return (
    <BaseCollapsible.Panel className={cn(collapsibleContentVariants(), className)}>
      {children}
    </BaseCollapsible.Panel>
  );
}

interface CollapsibleComponent {
  (props: ComponentProps<typeof BaseCollapsible.Root>): React.JSX.Element;
  Trigger: typeof CollapsibleTrigger;
  Content: typeof CollapsibleContent;
}

function CollapsibleRoot(props: ComponentProps<typeof BaseCollapsible.Root>) {
  return <BaseCollapsible.Root {...props} />;
}

export const Collapsible = CollapsibleRoot as unknown as CollapsibleComponent;
Collapsible.Trigger = CollapsibleTrigger;
Collapsible.Content = CollapsibleContent;

export type { CollapsibleTriggerProps, CollapsibleContentProps };
