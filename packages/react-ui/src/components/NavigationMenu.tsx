/**
 * A row of navigation links on Base UI: a `<nav>` landmark around a list of links, one of
 * which may be the current page. Links only, so it is complete as server-rendered HTML.
 */

import type { ReactNode } from 'react';
import { NavigationMenu as BaseNavigationMenu } from '@base-ui/react/navigation-menu';
import { cva } from 'class-variance-authority';
import { cn } from '../lib/cn';

export const navigationMenuListVariants = cva(
  'flex items-center gap-4 font-sans text-sm whitespace-nowrap'
);

// The current link changes colour and underline only, so marking it never shifts its neighbours.
// Neutral, not primary: a nav shared by two brands reads the same on both.
export const navigationMenuLinkVariants = cva([
  'inline-flex min-h-11 items-center rounded-control',
  'text-neutral-11 underline-offset-4 transition-colors hover:text-neutral-12 hover:underline',
  'aria-[current]:text-neutral-12 aria-[current]:underline',
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
]);

interface NavigationMenuProps {
  'aria-label': string;
  children: ReactNode;
  className?: string;
}

interface NavigationMenuLinkProps {
  href: string;
  /**
   * `'page'` for the page being shown; `true` for the section that holds it.
   */
  current?: 'page' | true;
  children: ReactNode;
  className?: string;
}

function NavigationMenuLink({ href, current, children, className }: NavigationMenuLinkProps) {
  return (
    <BaseNavigationMenu.Item>
      <BaseNavigationMenu.Link
        href={href}
        active={current === 'page'}
        aria-current={current}
        className={cn(navigationMenuLinkVariants(), className)}
      >
        {children}
      </BaseNavigationMenu.Link>
    </BaseNavigationMenu.Item>
  );
}

interface NavigationMenuComponent {
  (props: NavigationMenuProps): React.JSX.Element;
  Link: typeof NavigationMenuLink;
}

function NavigationMenuRoot({ 'aria-label': label, children, className }: NavigationMenuProps) {
  return (
    <BaseNavigationMenu.Root aria-label={label}>
      <BaseNavigationMenu.List className={cn(navigationMenuListVariants(), className)}>
        {children}
      </BaseNavigationMenu.List>
    </BaseNavigationMenu.Root>
  );
}

export const NavigationMenu = NavigationMenuRoot as unknown as NavigationMenuComponent;
NavigationMenu.Link = NavigationMenuLink;

export type { NavigationMenuProps, NavigationMenuLinkProps };
