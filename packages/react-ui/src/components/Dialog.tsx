/**
 * Modal dialog on Base UI: focus trap, scroll lock and dismissal come from Base UI.
 * The portal renders into `#app-portal-root` at `Z_DIALOG`.
 */

import { useRef, type ReactNode } from 'react';
import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';
import { Z_DIALOG } from '../lib/z-index';
import { getPortalContainerRef } from '../lib/portal';
import { autofocusIn } from '../lib/autofocus';

// Overlay and popup variants model the two layers Base UI renders; the rest cover the parts.

// The exit runs off `data-ending-style`, which a one-shot `animate-in` keyframe cannot do.
export const dialogOverlayVariants = cva([
  'fixed inset-0 bg-black/50',
  'transition-opacity',
  'data-[starting-style]:opacity-0 data-[ending-style]:opacity-0',
]);

export const dialogContentVariants = cva(
  [
    'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2',
    'w-[calc(100%-2rem)] font-sans',
    'bg-surface-page border border-border-structural rounded-window shadow-window',
    'transition-[opacity,transform]',
    'data-[starting-style]:opacity-0 data-[starting-style]:translate-y-1',
    'data-[ending-style]:opacity-0',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
  ],
  {
    variants: {
      maxWidth: {
        sm: 'max-w-sm',
        md: 'max-w-md',
        lg: 'max-w-lg',
        xl: 'max-w-xl',
        '2xl': 'max-w-2xl',
        '4xl': 'max-w-4xl',
        full: 'max-w-[calc(100vw-2rem)] max-h-[calc(100vh-2rem)] overflow-auto',
      },
    },
    defaultVariants: {
      maxWidth: 'md',
    },
  }
);

export const dialogHeaderVariants = cva([
  'flex items-center justify-between px-6 py-4 border-b border-border-structural',
]);

export const dialogTitleVariants = cva(['text-lg font-semibold text-neutral-12']);

export const dialogDescriptionVariants = cva(['text-sm text-neutral-11']);

export const dialogCloseVariants = cva([
  'flex items-center justify-center',
  'w-11 h-11 md:w-8 md:h-8 pointer-coarse:w-11 pointer-coarse:h-11',
  'text-neutral-11 hover:text-neutral-12',
  'hover:bg-surface-control rounded-full',
  'transition-colors',
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
]);

export const dialogBodyVariants = cva(['px-6 py-4']);

export const dialogFooterVariants = cva([
  'flex items-center justify-end gap-3 px-6 py-4 border-t border-border-structural',
]);

type DialogContentCvaProps = VariantProps<typeof dialogContentVariants>;
type DialogMaxWidth = NonNullable<DialogContentCvaProps['maxWidth']>;

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  maxWidth?: DialogMaxWidth;
  children: ReactNode;
  className?: string;
}

interface DialogHeaderProps {
  children: ReactNode;
  showClose?: boolean;
  className?: string;
}

interface DialogBodyProps {
  children: ReactNode;
  className?: string;
}

interface DialogDescriptionProps {
  /** Description content (wired as the dialog's `aria-describedby`) */
  children: ReactNode;
  className?: string;
}

interface DialogFooterProps {
  children: ReactNode;
  className?: string;
}

function DialogHeader({ children, showClose = true, className }: DialogHeaderProps) {
  return (
    <div className={cn(dialogHeaderVariants(), className)}>
      <BaseDialog.Title className={cn(dialogTitleVariants())}>{children}</BaseDialog.Title>
      {showClose && (
        <BaseDialog.Close className={cn(dialogCloseVariants())} aria-label="Close">
          <X className="w-5 h-5 md:w-4 md:h-4 pointer-coarse:w-5 pointer-coarse:h-5" />
        </BaseDialog.Close>
      )}
    </div>
  );
}

function DialogBody({ children, className }: DialogBodyProps) {
  return <div className={cn(dialogBodyVariants(), className)}>{children}</div>;
}

function DialogDescription({ children, className }: DialogDescriptionProps) {
  return (
    <BaseDialog.Description className={cn(dialogDescriptionVariants(), className)}>
      {children}
    </BaseDialog.Description>
  );
}

function DialogFooter({ children, className }: DialogFooterProps) {
  return <div className={cn(dialogFooterVariants(), className)}>{children}</div>;
}

interface DialogComponent {
  (props: DialogProps): React.JSX.Element | null;
  Header: typeof DialogHeader;
  Body: typeof DialogBody;
  Description: typeof DialogDescription;
  Footer: typeof DialogFooter;
}

function DialogBase({ open, onOpenChange, maxWidth = 'md', children, className }: DialogProps) {
  const popup = useRef<HTMLDivElement>(null);
  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseDialog.Portal container={getPortalContainerRef()}>
        {/* Forced: Base UI skips a nested root's backdrop, leaving a drawer under it undimmed. */}
        <BaseDialog.Backdrop
          forceRender
          className={cn(dialogOverlayVariants())}
          style={{ zIndex: Z_DIALOG }}
        />
        <BaseDialog.Popup
          ref={popup}
          // Without a marked element, Base UI's own default: the popup itself on a touch open.
          initialFocus={(openType) =>
            autofocusIn(popup) ?? (openType === 'touch' ? popup.current : true)
          }
          className={cn(dialogContentVariants({ maxWidth }), className)}
          style={{ zIndex: Z_DIALOG }}
        >
          {children}
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

export const Dialog = DialogBase as DialogComponent;
Dialog.Header = DialogHeader;
Dialog.Body = DialogBody;
Dialog.Description = DialogDescription;
Dialog.Footer = DialogFooter;

export type {
  DialogProps,
  DialogHeaderProps,
  DialogBodyProps,
  DialogDescriptionProps,
  DialogFooterProps,
  DialogMaxWidth,
};
