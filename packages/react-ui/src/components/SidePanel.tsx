/**
 * A panel beside a main column: docked into the page where there is room, a sheet where not.
 * Closed, it takes no space. Below `dockAt` the same node mounts in an end-side `Drawer`.
 * The opener is a disclosure, a button with `aria-expanded`, at every width.
 */
import { useRef, type ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { Drawer, type DrawerWidth } from './Drawer';
import { PaneHeader } from './PaneHeader';
import { PaneToggle } from './PaneToggle';
import { useBreakpoint } from '../hooks/useBreakpoint';
import { usePaneFocusHandoff } from '../hooks/usePaneFocusHandoff';
import { cn } from '../lib/cn';

// One edge, one owner: the inline-end inset belongs to the rows that touch it, not the column.
export const sidePanelDockVariants = cva([
  'flex h-full w-96 shrink-0 flex-col border-s border-border-structural bg-surface-page',
  'pb-[env(safe-area-inset-bottom)]',
]);

export const sidePanelBodyVariants = cva('min-h-0 flex-1', {
  variants: {
    /** The body pads and scrolls nothing itself, for content that owns its own scroller. */
    flush: {
      true: 'flex flex-col pe-[env(safe-area-inset-right)]',
      false: 'overflow-y-auto p-4 pe-[max(1rem,env(safe-area-inset-right))]',
    },
  },
  defaultVariants: { flush: false },
});

export type SidePanelDockAt = 'lg' | 'xl';

export interface SidePanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  id?: string;
  dockAt?: SidePanelDockAt;
  /** Its width below `dockAt`; the default mirrors `SidebarShell`'s drawer. */
  drawerWidth?: DrawerWidth;
  hideTitle?: boolean;
  headerLeading?: ReactNode;
  headerTrailing?: ReactNode;
  /**
   * Drawn in the header row in place of the title, docked or as a drawer, such as the tabs that
   * choose what the panel shows. `title` stays its accessible name.
   */
  header?: ReactNode;
  /** The body neither pads nor scrolls, so its content can hold a scroller of its own. */
  flush?: boolean;
  children: ReactNode;
  className?: string;
}

export function SidePanel({
  open,
  onOpenChange,
  title,
  id,
  dockAt = 'lg',
  drawerWidth,
  hideTitle = false,
  headerLeading,
  headerTrailing,
  header,
  flush = false,
  children,
  className,
}: SidePanelProps) {
  const docked = useBreakpoint(dockAt);
  const aside = useRef<HTMLElement>(null);
  usePaneFocusHandoff(docked && open, 'end', aside);
  if (!docked) {
    return (
      <Drawer
        isOpen={open}
        onClose={() => onOpenChange(false)}
        title={title}
        hideTitle={hideTitle}
        header={header}
        flush={flush}
        closeLabel={`Hide ${title.toLowerCase()}`}
        side="end"
        width={drawerWidth}
        className={className}
      >
        {children}
      </Drawer>
    );
  }
  if (!open) return null;
  return (
    <aside
      ref={aside}
      id={id}
      aria-label={title}
      className={cn(sidePanelDockVariants(), className)}
    >
      <PaneHeader
        level={2}
        title={title}
        hideTitle={hideTitle || header !== undefined}
        topInset="safe"
        titleLines={2}
        leading={
          header === undefined ? (
            headerLeading
          ) : (
            <>
              {headerLeading}
              <div className="min-w-0 flex-1">{header}</div>
            </>
          )
        }
        trailing={
          <>
            {headerTrailing}
            <PaneToggle
              side="end"
              expanded
              paneLabel={title}
              controls={id}
              onExpandedChange={(next) => {
                if (!next) onOpenChange(false);
              }}
            />
          </>
        }
      />
      <div className={sidePanelBodyVariants({ flush })}>{children}</div>
    </aside>
  );
}

/** Whether a `SidePanel` with this `dockAt` is docked into the page at this width. */
export function useSidePanelDocked(dockAt: SidePanelDockAt = 'lg'): boolean {
  return useBreakpoint(dockAt);
}
