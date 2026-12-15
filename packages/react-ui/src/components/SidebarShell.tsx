/**
 * A single-screen app frame: a sidebar beside one main column, filling the viewport.
 * For a product that is one screen rather than destinations; `AppShell` is for those.
 * At `lg` and up the sidebar is a rail, below it a `Drawer`: one node, so one state.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { Drawer } from './Drawer';
import { PaneHeader } from './PaneHeader';
import { PaneToggle } from './PaneToggle';
import { SkipLink } from './SkipLink';
import { useBreakpoint } from '../hooks/useBreakpoint';
import { usePaneFocusHandoff } from '../hooks/usePaneFocusHandoff';
import { cn } from '../lib/cn';

// The frame is the viewport: `h-dvh` makes only what is inside it scroll.
export const sidebarShellVariants = cva(
  'relative flex h-dvh w-full overflow-hidden bg-surface-page'
);

// Padding splits between rail and body, so a header row's rule runs edge to edge.
export const sidebarShellRailVariants = cva(
  'flex w-72 shrink-0 flex-col border-e border-border-structural bg-surface-chrome',
  {
    variants: {
      header: {
        true: '',
        false: 'pt-[max(0.75rem,env(safe-area-inset-top))]',
      },
    },
    defaultVariants: {
      header: false,
    },
  }
);

export const sidebarShellRailBodyVariants = cva(
  'flex min-h-0 min-w-0 flex-1 flex-col px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]',
  {
    variants: {
      // `padded` where the rail has already paid the top inset; `flush` where a header row has.
      top: {
        padded: '',
        flush: 'pt-3',
      },
    },
    defaultVariants: {
      top: 'padded',
    },
  }
);

// `min-w-0` lets a long line inside shrink instead of widening the frame.
export const sidebarShellMainVariants = cva('flex min-h-0 min-w-0 flex-1 flex-col outline-none');

export interface SidebarShellProps {
  sidebar: ReactNode;
  sidebarLabel: string;
  sidebarOpen: boolean;
  onSidebarOpenChange: (open: boolean) => void;
  /** Collapsed at `lg` and up: the rail unmounts rather than narrowing to glyphs. */
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  /**
   * Drawn in the sidebar's header row, the rail's and the drawer's alike, such as a control that
   * names where the sidebar is. Neither row then draws `sidebarLabel`: it stays the region's name.
   */
  sidebarHeader?: ReactNode;
  children: ReactNode;
  skipLinkLabel?: string;
  mainId?: string;
  className?: string;
}

export function SidebarShell({
  sidebar,
  sidebarLabel,
  sidebarOpen,
  onSidebarOpenChange,
  collapsed = false,
  onCollapsedChange,
  sidebarHeader,
  children,
  skipLinkLabel = 'Skip to content',
  mainId = 'main',
  className,
}: SidebarShellProps) {
  const isDesktop = useBreakpoint('lg');
  const railShown = isDesktop && !collapsed;
  const hasHeader = sidebarHeader !== undefined || onCollapsedChange !== undefined;
  const rail = useRef<HTMLElement>(null);
  usePaneFocusHandoff(railShown, 'start', rail);

  // An open drawer is closed here, or a narrowed window would open one nobody asked for.
  useEffect(() => {
    if (isDesktop && sidebarOpen) onSidebarOpenChange(false);
  }, [isDesktop, sidebarOpen, onSidebarOpenChange]);

  return (
    <div data-sidebar-shell="" className={cn(sidebarShellVariants(), className)}>
      <SkipLink targetId={mainId}>{skipLinkLabel}</SkipLink>
      {railShown && (
        <nav
          ref={rail}
          aria-label={sidebarLabel}
          className={cn(sidebarShellRailVariants({ header: hasHeader }))}
        >
          {hasHeader && (
            <PaneHeader
              title={sidebarLabel}
              // Not visible: the `<nav>` names the region, so a drawn copy would repeat it.
              hideTitle
              leading={
                sidebarHeader !== undefined && <div className="min-w-0 flex-1">{sidebarHeader}</div>
              }
              trailing={
                onCollapsedChange && (
                  <PaneToggle
                    side="start"
                    expanded
                    paneLabel={sidebarLabel}
                    onExpandedChange={(next) => onCollapsedChange(!next)}
                  />
                )
              }
              className="bg-surface-chrome"
            />
          )}
          <div
            className={cn(sidebarShellRailBodyVariants({ top: hasHeader ? 'flush' : 'padded' }))}
          >
            {sidebar}
          </div>
        </nav>
      )}
      {!isDesktop && (
        <Drawer
          isOpen={sidebarOpen}
          onClose={() => onSidebarOpenChange(false)}
          title={sidebarLabel}
          header={sidebarHeader}
          surface="chrome"
          closeLabel={`Hide ${sidebarLabel.toLowerCase()}`}
        >
          {sidebar}
        </Drawer>
      )}
      <main id={mainId} tabIndex={-1} className={cn(sidebarShellMainVariants())}>
        {children}
      </main>
    </div>
  );
}

/** Whether the rail is in the page at this width, so a header must offer the way back. */
export function useSidebarRailShown(collapsed = false): boolean {
  return useBreakpoint('lg') && !collapsed;
}
