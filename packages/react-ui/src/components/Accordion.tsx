/**
 * A stack of sections on Base UI. A closed panel stays in the DOM (`hiddenUntilFound`), so
 * in-page search finds text in it and crawlers read every panel.
 */

import type { ComponentProps, ReactNode } from 'react';
import { Accordion as BaseAccordion } from '@base-ui/react/accordion';
import { cva } from 'class-variance-authority';
import { cn } from '../lib/cn';

export const accordionVariants = cva(
  'font-sans divide-y divide-border-structural border-y border-border-structural'
);

// The 44px floor below `md`, as Collapsible's trigger.
export const accordionTriggerVariants = cva([
  'group flex w-full min-h-11 items-center justify-between gap-3 py-3 text-left',
  'text-sm font-medium text-neutral-12 hover:text-primary-11 transition-colors cursor-pointer',
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8 rounded-control',
]);

// Base UI's `--accordion-panel-height` keeps the open and close transition CSS-only.
export const accordionPanelVariants = cva([
  'overflow-hidden text-sm text-neutral-11',
  'transition-[height] duration-200 ease-out',
  'h-[var(--accordion-panel-height)]',
  'data-[starting-style]:h-0 data-[ending-style]:h-0',
]);

interface AccordionItemProps {
  value: string;
  children: ReactNode;
  className?: string;
}

interface AccordionTriggerProps {
  children: ReactNode;
  className?: string;
}

interface AccordionPanelProps {
  children: ReactNode;
  className?: string;
}

type AccordionProps = Pick<
  ComponentProps<typeof BaseAccordion.Root>,
  'value' | 'defaultValue' | 'onValueChange' | 'multiple' | 'disabled' | 'children'
> & {
  className?: string;
};

function AccordionItem({ value, children, className }: AccordionItemProps) {
  return (
    <BaseAccordion.Item value={value} className={className}>
      {children}
    </BaseAccordion.Item>
  );
}

function AccordionTrigger({ children, className }: AccordionTriggerProps) {
  return (
    <BaseAccordion.Header className="m-0">
      <BaseAccordion.Trigger className={cn(accordionTriggerVariants(), className)}>
        {children}
      </BaseAccordion.Trigger>
    </BaseAccordion.Header>
  );
}

function AccordionPanel({ children, className }: AccordionPanelProps) {
  return (
    <BaseAccordion.Panel hiddenUntilFound className={cn(accordionPanelVariants(), className)}>
      <div className="pb-3">{children}</div>
    </BaseAccordion.Panel>
  );
}

interface AccordionComponent {
  (props: AccordionProps): React.JSX.Element;
  Item: typeof AccordionItem;
  Trigger: typeof AccordionTrigger;
  Panel: typeof AccordionPanel;
}

function AccordionRoot({ className, ...props }: AccordionProps) {
  return <BaseAccordion.Root {...props} className={cn(accordionVariants(), className)} />;
}

export const Accordion = AccordionRoot as unknown as AccordionComponent;
Accordion.Item = AccordionItem;
Accordion.Trigger = AccordionTrigger;
Accordion.Panel = AccordionPanel;

export type { AccordionProps, AccordionItemProps, AccordionTriggerProps, AccordionPanelProps };
