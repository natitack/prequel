/**
 * Controlled popover overlay on Base UI, which owns positioning, dismissal and focus management.
 * Popups portal into `#app-portal-root`, the positioner at `Z_POPOVER`: the popup is unpositioned.
 */

import { isValidElement, type ComponentProps, type ReactNode } from 'react';
import { Popover as BasePopover } from '@base-ui/react/popover';
import { cva } from 'class-variance-authority';
import { cn } from '../lib/cn';
import { Z_POPOVER } from '../lib/z-index';
import { getPortalContainerRef } from '../lib/portal';

export const popoverVariants = cva([
  'bg-surface-page border border-border-structural rounded-window shadow-overlay font-sans',
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
]);

export interface PopoverProps {
  children: ReactNode;
  content: ReactNode;
  /** Controlled open state. Omit it for an uncontrolled popover, which `defaultOpen` seeds. */
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  defaultOpen?: boolean;
  position?: 'top' | 'bottom' | 'left' | 'right';
  align?: 'start' | 'center' | 'end';
  /** The popup's accessible name. A dialog with none is announced as a nameless one. */
  label?: string;
  initialFocus?: ComponentProps<typeof BasePopover.Popup>['initialFocus'];
  className?: string;
}

type PopoverTriggerProps = ComponentProps<typeof BasePopover.Trigger>;

/**
 * Hands a single element child to Base UI's `render` prop, so the caller's element is the trigger.
 * `nativeButton={false}` would duplicate the role here, and a class merge would drop its classes.
 */
function PopoverTrigger({ children, render, ...props }: PopoverTriggerProps) {
  if (render === undefined && isValidElement(children)) {
    return <BasePopover.Trigger {...props} render={children} />;
  }
  return (
    <BasePopover.Trigger {...props} render={render} nativeButton={false}>
      {children}
    </BasePopover.Trigger>
  );
}

export function Popover({
  children,
  content,
  isOpen,
  onOpenChange,
  defaultOpen,
  position = 'bottom',
  align = 'start',
  label,
  initialFocus,
  className,
}: PopoverProps) {
  // Controlled when `isOpen` is given; `open={undefined}` beside `defaultOpen` would warn.
  const rootProps =
    isOpen !== undefined ? { open: isOpen, onOpenChange } : { defaultOpen, onOpenChange };
  return (
    <BasePopover.Root {...rootProps}>
      <PopoverTrigger>{children}</PopoverTrigger>
      <BasePopover.Portal container={getPortalContainerRef()}>
        <BasePopover.Positioner
          side={position}
          align={align}
          sideOffset={8}
          style={{ zIndex: Z_POPOVER }}
        >
          <BasePopover.Popup
            data-popover=""
            aria-label={label}
            initialFocus={initialFocus}
            className={cn(popoverVariants(), className)}
          >
            {content}
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  );
}
