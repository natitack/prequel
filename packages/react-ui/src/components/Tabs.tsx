/**
 * Tab navigation on Base UI: its tab roles, keyboard navigation and focus management.
 * Tab triggers use the same `ring-2 ring-offset-2` focus ring as the other primitives.
 */

import type { ReactNode } from 'react';
import { Tabs as BaseTabs } from '@base-ui/react/tabs';
import { cva } from 'class-variance-authority';
import { cn } from '../lib/cn';

/**
 * `import.meta.env` is typed locally: `vite/client` is not in this package's types.
 */
const isDevelopment = (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV === true;

export const tabsVariants = cva(['font-sans']);

export const tabsListVariants = cva(['flex border-b border-border-structural']);

export const tabsTriggerVariants = cva(
  [
    // `md:min-h-9` keeps the desktop height: `py-2` and `border-b-2` make 38px, so 36px is free.
    // `inline-flex` centres the label in the 44px floor; without it the text sits at the top.
    'inline-flex items-center justify-center min-h-11 md:min-h-9 pointer-coarse:min-h-11',
    'px-4 py-2 text-sm font-medium transition-colors',
    'border-b-2 -mb-px',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
  ],
  {
    variants: {
      active: {
        true: 'text-primary-11 border-primary-9',
        false:
          'text-neutral-11 border-transparent hover:text-neutral-12 hover:border-border-interactive',
      },
    },
    defaultVariants: {
      active: false,
    },
  }
);

export const tabsContentVariants = cva(['pt-4']);

interface TabsProps {
  /**
   * The selected tab, controlled. The selection survives the tab set being rebuilt underneath it.
   */
  value?: string;
  onValueChange?: (value: string) => void;
  /**
   * Initial tab, uncontrolled; ignored when `value` is given. Omitted, it selects the first tab.
   */
  defaultTab?: string;
  children: ReactNode;
  className?: string;
}

interface TabListProps {
  children: ReactNode;
  className?: string;
}

interface TabProps {
  value: string;
  children: ReactNode;
  className?: string;
}

interface TabPanelProps {
  value: string;
  children: ReactNode;
  className?: string;
  /**
   * Keep the panel mounted while hidden, so in-progress form state survives a sibling tab.
   */
  keepMounted?: boolean;
  /** Kept laid out while hidden, unseen and inert, so panels in one grid cell share a height. */
  keepLayout?: boolean;
}

export function Tabs({ value, onValueChange, defaultTab, children, className }: TabsProps) {
  // A controlled `Tabs` with no handler is a frozen tab set, so this warns in development.
  if (isDevelopment && value !== undefined && onValueChange === undefined) {
    console.warn(
      '[Tabs] `value` makes this tab set controlled, but no `onValueChange` was passed, ' +
        'so it can never change. Pass `onValueChange`, or use `defaultTab` for an uncontrolled tab set.'
    );
  }

  return (
    <BaseTabs.Root
      value={value}
      defaultValue={defaultTab}
      // The coalesce covers an uncontrolled root reporting `null` after every tab unmounts.
      onValueChange={(next) => onValueChange?.((next ?? '') as string)}
      className={cn(tabsVariants(), className)}
    >
      {children}
    </BaseTabs.Root>
  );
}

export function TabList({ children, className }: TabListProps) {
  return <BaseTabs.List className={cn(tabsListVariants(), className)}>{children}</BaseTabs.List>;
}

export function Tab({ value, children, className }: TabProps) {
  return (
    <BaseTabs.Tab
      value={value}
      className={(state) => cn(tabsTriggerVariants({ active: state.active }), className)}
    >
      {children}
    </BaseTabs.Tab>
  );
}

export function TabPanel({ value, children, className, keepMounted, keepLayout }: TabPanelProps) {
  return (
    <BaseTabs.Panel
      value={value}
      keepMounted={keepMounted === true || keepLayout === true}
      className={(state) =>
        cn(tabsContentVariants(), keepLayout && state.hidden && 'invisible', className)
      }
      render={
        keepLayout
          ? (props, state) => (
              <div
                {...props}
                hidden={false}
                inert={state.hidden}
                aria-hidden={state.hidden || undefined}
              />
            )
          : undefined
      }
    >
      {children}
    </BaseTabs.Panel>
  );
}

export type { TabsProps, TabListProps, TabProps, TabPanelProps };
