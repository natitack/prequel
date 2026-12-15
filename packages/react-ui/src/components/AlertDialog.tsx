/**
 * Modal confirmation dialog on Base UI. Backdrop clicks do not dismiss it: the user must commit
 * through an action. It shares the modal stacking layer, `Z_DIALOG`, with Dialog.
 */

import type { ReactNode } from 'react';
import { AlertDialog as BaseAlertDialog } from '@base-ui/react/alert-dialog';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';
import { Button, type ButtonColor } from './Button';
import { Z_DIALOG } from '../lib/z-index';
import { getPortalContainerRef } from '../lib/portal';

export const alertDialogOverlayVariants = cva(['fixed inset-0 bg-black/50']);

export const alertDialogContentVariants = cva(
  [
    'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2',
    'w-[calc(100%-2rem)] max-w-md font-sans',
    'bg-surface-page border border-border-structural rounded-window shadow-window',
    'px-6! py-5!',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
  ],
  {
    variants: {
      tone: {
        default: '',
        // The red accent border flags a harmful action before the copy is read.
        danger: 'border-destructive-7',
      },
    },
    defaultVariants: {
      tone: 'default',
    },
  }
);

export const alertDialogTitleVariants = cva(['text-lg font-semibold text-neutral-12']);

export const alertDialogDescriptionVariants = cva(['text-sm text-neutral-11 mt-2']);

export const alertDialogActionsVariants = cva(['flex items-center justify-end gap-3 mt-6']);

type AlertDialogContentCvaProps = VariantProps<typeof alertDialogContentVariants>;
type AlertDialogTone = NonNullable<AlertDialogContentCvaProps['tone']>;

interface AlertDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  className?: string;
  /** Visual tone. `danger` surfaces a destructive accent border on the panel. */
  tone?: AlertDialogTone;
}

interface AlertDialogTitleProps {
  children: ReactNode;
  className?: string;
}

interface AlertDialogDescriptionProps {
  children: ReactNode;
  className?: string;
}

interface AlertDialogActionsProps {
  children: ReactNode;
  className?: string;
}

interface AlertDialogCancelProps {
  children: ReactNode;
  className?: string;
}

interface AlertDialogActionProps {
  children: ReactNode;
  /** Fires when the action is committed (before the dialog closes) */
  onClick?: () => void;
  color?: ButtonColor;
  className?: string;
}

function AlertDialogTitle({ children, className }: AlertDialogTitleProps) {
  return (
    <BaseAlertDialog.Title className={cn(alertDialogTitleVariants(), className)}>
      {children}
    </BaseAlertDialog.Title>
  );
}

function AlertDialogDescription({ children, className }: AlertDialogDescriptionProps) {
  return (
    <BaseAlertDialog.Description className={cn(alertDialogDescriptionVariants(), className)}>
      {children}
    </BaseAlertDialog.Description>
  );
}

function AlertDialogActions({ children, className }: AlertDialogActionsProps) {
  return <div className={cn(alertDialogActionsVariants(), className)}>{children}</div>;
}

function AlertDialogClose(props: React.ComponentProps<typeof BaseAlertDialog.Close>) {
  return <BaseAlertDialog.Close {...props} />;
}

// `.Cancel` and `.Action` close the dialog through Base UI's `AlertDialog.Close`.
function AlertDialogCancel({ children, className }: AlertDialogCancelProps) {
  return (
    <BaseAlertDialog.Close
      render={<Button variant="outline" color="neutral" size="sm" className={className} />}
    >
      {children}
    </BaseAlertDialog.Close>
  );
}

function AlertDialogAction({
  children,
  onClick,
  color = 'accent',
  className,
}: AlertDialogActionProps) {
  return (
    <BaseAlertDialog.Close
      onClick={onClick}
      render={<Button variant="solid" color={color} size="sm" className={className} />}
    >
      {children}
    </BaseAlertDialog.Close>
  );
}

interface AlertDialogComponent {
  (props: AlertDialogProps): React.JSX.Element | null;
  Title: typeof AlertDialogTitle;
  Description: typeof AlertDialogDescription;
  Actions: typeof AlertDialogActions;
  Cancel: typeof AlertDialogCancel;
  Action: typeof AlertDialogAction;
  Close: typeof AlertDialogClose;
}

function AlertDialogBase({
  open,
  onOpenChange,
  tone = 'default',
  children,
  className,
}: AlertDialogProps) {
  return (
    <BaseAlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseAlertDialog.Portal container={getPortalContainerRef()}>
        {/* Forced: Base UI skips a nested root's backdrop, leaving a drawer under it undimmed. */}
        <BaseAlertDialog.Backdrop
          forceRender
          className={cn(alertDialogOverlayVariants())}
          style={{ zIndex: Z_DIALOG }}
        />
        <BaseAlertDialog.Popup
          className={cn(alertDialogContentVariants({ tone }), className)}
          style={{ zIndex: Z_DIALOG }}
        >
          {children}
        </BaseAlertDialog.Popup>
      </BaseAlertDialog.Portal>
    </BaseAlertDialog.Root>
  );
}

export const AlertDialog = AlertDialogBase as AlertDialogComponent;
AlertDialog.Title = AlertDialogTitle;
AlertDialog.Description = AlertDialogDescription;
AlertDialog.Actions = AlertDialogActions;
AlertDialog.Cancel = AlertDialogCancel;
AlertDialog.Action = AlertDialogAction;
AlertDialog.Close = AlertDialogClose;

export type {
  AlertDialogProps,
  AlertDialogTitleProps,
  AlertDialogDescriptionProps,
  AlertDialogActionsProps,
  AlertDialogCancelProps,
  AlertDialogActionProps,
  AlertDialogTone,
};
