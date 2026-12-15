/**
 * Two-step confirmation: the trigger opens an `AlertDialog`, and only its Confirm fires
 * `onConfirm`. Cancel, Escape and a backdrop click do not.
 */

import { useState, isValidElement, cloneElement, type ReactNode, type MouseEvent } from 'react';
import { Button, type ButtonColor } from './Button';
import { AlertDialog } from './AlertDialog';
import { cn } from '../lib/cn';

interface ConfirmButtonProps {
  onConfirm: () => void;
  confirmLabel?: string;
  confirmColor?: ButtonColor;
  cancelLabel?: string;
  title?: string;
  description?: string;
  /** The trigger element; open-on-click merges onto it. A non-element child gets a `<button>`. */
  children: ReactNode;
  loading?: boolean;
  className?: string;
}

export function ConfirmButton({
  onConfirm,
  confirmLabel = 'Confirm',
  confirmColor = 'danger',
  cancelLabel = 'Cancel',
  title,
  description,
  children,
  loading = false,
  className,
}: ConfirmButtonProps) {
  const [open, setOpen] = useState(false);

  const handleTriggerClick = () => {
    setOpen(true);
  };

  const handleConfirm = () => {
    onConfirm();
    setOpen(false);
  };

  const handleCancel = () => {
    setOpen(false);
  };

  const tone = confirmColor === 'danger' ? 'danger' : 'default';
  const resolvedTitle = title ?? `${confirmLabel}?`;

  const trigger = isValidElement<{ onClick?: (e: MouseEvent) => void; className?: string }>(
    children
  ) ? (
    cloneElement(children, {
      onClick: (e: MouseEvent) => {
        children.props.onClick?.(e);
        handleTriggerClick();
      },
      className: cn(children.props.className, className),
    })
  ) : (
    <button type="button" className={cn('font-sans', className)} onClick={handleTriggerClick}>
      {children}
    </button>
  );

  return (
    <>
      {trigger}
      <AlertDialog open={open} onOpenChange={setOpen} tone={tone}>
        <AlertDialog.Title>{resolvedTitle}</AlertDialog.Title>
        {description && <AlertDialog.Description>{description}</AlertDialog.Description>}
        <AlertDialog.Actions>
          <Button variant="outline" color="neutral" size="sm" onClick={handleCancel}>
            {cancelLabel}
          </Button>
          <Button
            variant="solid"
            size="sm"
            color={confirmColor}
            onClick={handleConfirm}
            loading={loading}
          >
            {confirmLabel}
          </Button>
        </AlertDialog.Actions>
      </AlertDialog>
    </>
  );
}

export type { ConfirmButtonProps };
