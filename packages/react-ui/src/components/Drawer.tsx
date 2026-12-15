/**
 * A modal side sheet anchored to an inline edge: Base UI's Drawer, with focus trap, scroll lock
 * and swipe to dismiss. The sideways sibling of `BottomSheet`.
 */
import { useRef, type CSSProperties, type ReactNode } from 'react';
import { Drawer as BaseDrawer } from '@base-ui/react/drawer';
import { cva, type VariantProps } from 'class-variance-authority';
import { IconButton } from './IconButton';
import { paneHeaderTitleVariants, paneHeaderVariants } from './PaneHeader';
import { paneGlyph } from './PaneToggle';
import { autofocusIn } from '../lib/autofocus';
import { cn } from '../lib/cn';
import { getPortalContainerRef } from '../lib/portal';
import { Z_DIALOG } from '../lib/z-index';

export const drawerOverlayVariants = cva([
  'fixed inset-0 bg-black/50',
  'transition-opacity data-[starting-style]:opacity-0 data-[ending-style]:opacity-0',
]);

// `h-dvh`, not `h-screen`: `vh` runs under the phone's browser toolbar.
// The slide is a transform driven by state, so `--drawer-off` rests it while closed.
export const drawerContentVariants = cva(
  [
    'fixed inset-y-0 flex h-dvh w-full flex-col font-sans',
    'shadow-window',
    'pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]',
    '[transform:translateX(var(--drawer-swipe-movement-x,0px))]',
    'data-[starting-style]:[transform:translateX(var(--drawer-off))]',
    'data-[ending-style]:[transform:translateX(var(--drawer-off))]',
    'transition-transform data-[swiping]:select-none',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
  ],
  {
    variants: {
      side: {
        start: [
          'start-0 rounded-e-window border-e border-border-structural ps-[env(safe-area-inset-left)]',
          '[--drawer-off:-100%] rtl:[--drawer-off:100%]',
        ],
        end: [
          'end-0 rounded-s-window border-s border-border-structural pe-[env(safe-area-inset-right)]',
          '[--drawer-off:100%] rtl:[--drawer-off:-100%]',
        ],
      },
      // `w-full max-w-*`, never `w-N max-w-full` — the latter still demands N.
      width: {
        sm: 'max-w-72',
        md: 'max-w-80',
        lg: 'max-w-96',
        // Nearly a phone's whole width, keeping a strip of backdrop to dismiss it by.
        wide: 'max-w-[min(calc(100%-2.5rem),28rem)]',
      },
      // A drawer standing in for a docked rail takes the rail's surface, so the tone holds.
      surface: {
        page: 'bg-surface-page',
        chrome: 'bg-surface-chrome',
      },
    },
    defaultVariants: {
      side: 'start',
      width: 'md',
      surface: 'page',
    },
  }
);

export const drawerBodyVariants = cva('min-h-0 flex-1', {
  variants: {
    flush: { true: 'flex flex-col', false: 'overflow-y-auto p-4' },
  },
  defaultVariants: { flush: false },
});

type DrawerContentCvaProps = VariantProps<typeof drawerContentVariants>;

export type DrawerSide = NonNullable<DrawerContentCvaProps['side']>;
export type DrawerWidth = NonNullable<DrawerContentCvaProps['width']>;
export type DrawerSurface = NonNullable<DrawerContentCvaProps['surface']>;

export interface DrawerProps {
  isOpen: boolean;
  /** Called when the drawer should close (backdrop, Escape, close button, swipe). */
  onClose: () => void;
  title: string;
  hideTitle?: boolean;
  /**
   * Drawn in the header row in place of the visible title, such as a control that names the
   * panel's place. `title` stays the dialog's accessible name.
   */
  header?: ReactNode;
  /** The body neither pads nor scrolls, so its content can hold a scroller of its own. */
  flush?: boolean;
  children: ReactNode;
  side?: DrawerSide;
  width?: DrawerWidth;
  surface?: DrawerSurface;
  closeLabel?: string;
  className?: string;
}

/** Base UI swipes in physical directions, so `side` maps through the document's. */
function swipeDirectionFor(side: DrawerSide): 'left' | 'right' {
  const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
  return (side === 'start') === rtl ? 'right' : 'left';
}

export function Drawer({
  isOpen,
  onClose,
  title,
  hideTitle = false,
  header,
  flush = false,
  children,
  side = 'start',
  width = 'md',
  surface = 'page',
  closeLabel = 'Close',
  className,
}: DrawerProps) {
  const layerStyle: CSSProperties = { zIndex: Z_DIALOG };
  const popup = useRef<HTMLDivElement>(null);

  return (
    <BaseDrawer.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      swipeDirection={swipeDirectionFor(side)}
    >
      <BaseDrawer.Portal container={getPortalContainerRef()}>
        {/* Forced: Base UI skips a nested root's backdrop, leaving the drawer under it undimmed. */}
        <BaseDrawer.Backdrop
          forceRender
          data-drawer-backdrop=""
          className={cn(drawerOverlayVariants())}
          style={layerStyle}
        />
        {/* Required: without the viewport, Base UI disables swipe and touch scroll locking. */}
        <BaseDrawer.Viewport>
          <BaseDrawer.Popup
            ref={popup}
            initialFocus={() => autofocusIn(popup) ?? popup.current}
            data-drawer=""
            data-side={side}
            className={cn(drawerContentVariants({ side, width, surface }), className)}
            style={layerStyle}
          >
            {/* `topInset: 'none'`: the popup above already pads the safe-area top, so a second inset
                would push the row a status bar's height into the panel. */}
            <div
              className={cn(
                paneHeaderVariants({
                  topInset: 'none',
                  end: 'control',
                  divider: !hideTitle,
                  hideTitle,
                }),
                surface === 'chrome' && 'bg-surface-chrome'
              )}
            >
              <BaseDrawer.Title
                className={cn(
                  paneHeaderTitleVariants({ lines: 1 }),
                  (hideTitle || header !== undefined) && 'sr-only'
                )}
              >
                {title}
              </BaseDrawer.Title>
              {header !== undefined && <div className="min-w-0 flex-1">{header}</div>}
              {/* 44px at every width: a drawer is a touch surface on a tablet too. */}
              <BaseDrawer.Close
                render={
                  <IconButton
                    label={closeLabel}
                    icon={paneGlyph(side, true)}
                    variant="ghost"
                    color="neutral"
                    className="md:min-h-11 md:min-w-11"
                  />
                }
              />
            </div>

            <div className={cn(drawerBodyVariants({ flush }))}>{children}</div>
          </BaseDrawer.Popup>
        </BaseDrawer.Viewport>
      </BaseDrawer.Portal>
    </BaseDrawer.Root>
  );
}
