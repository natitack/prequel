/**
 * The shared slide-up sheet on Base UI Drawer: focus trap, scroll lock and swipe-to-dismiss.
 * `data-bottomsheet` and the handle test id are the hooks for E2E drag-down tests.
 */
import type { ComponentProps, CSSProperties, ReactNode } from 'react';
import { Drawer } from '@base-ui/react/drawer';
import { X } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { IconButton } from './IconButton';
import { cn } from '../lib/cn';
import { getPortalContainerRef } from '../lib/portal';
import { Z_DIALOG } from '../lib/z-index';

export const bottomSheetOverlayVariants = cva(['fixed inset-0 bg-black/50']);

// The edge facing the page is ruled: a shadow alone is lost on a dark page.
export const bottomSheetContentVariants = cva(
  [
    'fixed bottom-0 left-0 right-0 flex flex-col font-sans',
    'bg-surface-page rounded-t-window border-t border-border-structural shadow-window',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
  ],
  {
    variants: {
      position: {
        bottom: '',
      },
    },
    defaultVariants: {
      position: 'bottom',
    },
  }
);

export const bottomSheetHandleVariants = cva(['flex shrink-0 justify-center pt-3! pb-2!']);
export const bottomSheetHandleBarVariants = cva(['w-10 h-1 bg-neutral-6 rounded-full']);
export const bottomSheetHeaderVariants = cva([
  'flex shrink-0 items-center justify-between px-4! pb-3! border-b border-border-structural',
]);
export const bottomSheetTitleVariants = cva(['text-lg font-semibold text-neutral-12']);
export const bottomSheetBodyVariants = cva([
  'min-h-0 flex-1 overflow-y-auto px-4! pt-4! pb-[max(1rem,env(safe-area-inset-bottom))]!',
]);

type BottomSheetContentCvaProps = VariantProps<typeof bottomSheetContentVariants>;

export interface BottomSheetProps {
  /** Whether the sheet is open. */
  isOpen: boolean;
  /** Called when the sheet should close (backdrop, Escape, close button, swipe). */
  onClose: () => void;
  title: string;
  children: ReactNode;
  maxHeight?: number;
  closeLabel?: string;
  className?: string;
  /** Omitted, the sheet takes focus, since a focused text field raises the phone keyboard. */
  initialFocus?: ComponentProps<typeof Drawer.Popup>['initialFocus'];
}

export function BottomSheet({
  isOpen,
  onClose,
  title,
  children,
  maxHeight = 85,
  closeLabel = 'Close',
  className,
  initialFocus,
}: BottomSheetProps) {
  const position: BottomSheetContentCvaProps['position'] = 'bottom';

  // `dvh`, not `vh`: `vh` ignores the browser toolbar, so the header would sit under it.
  const contentStyle: CSSProperties = {
    zIndex: Z_DIALOG,
    maxHeight: `${maxHeight}dvh`,
  };

  return (
    <Drawer.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Drawer.Portal container={getPortalContainerRef()}>
        {/* Forced: Base UI skips a nested root's backdrop, leaving a drawer under it undimmed. */}
        <Drawer.Backdrop
          forceRender
          className={cn(bottomSheetOverlayVariants())}
          style={{ zIndex: Z_DIALOG }}
        />
        {/* `Drawer.Viewport` is required: without it, swipe-to-dismiss and scroll locking are off.
            It carries no class: the popup is `position: fixed`, so the viewport only wraps behaviour. */}
        <Drawer.Viewport>
          <Drawer.Popup
            data-bottomsheet=""
            initialFocus={initialFocus}
            className={cn(bottomSheetContentVariants({ position }), className)}
            style={contentStyle}
          >
            <div className={cn(bottomSheetHandleVariants())} data-testid="bottomsheet-handle">
              <div className={cn(bottomSheetHandleBarVariants())} />
            </div>

            <div className={cn(bottomSheetHeaderVariants())}>
              <Drawer.Title className={cn(bottomSheetTitleVariants())}>{title}</Drawer.Title>
              {/* 44px at every width: a sheet is a touch surface. */}
              <Drawer.Close
                render={
                  <IconButton
                    label={closeLabel}
                    icon={X}
                    variant="ghost"
                    color="neutral"
                    className="md:min-h-11 md:min-w-11"
                  />
                }
              />
            </div>

            <div className={cn(bottomSheetBodyVariants())}>{children}</div>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
