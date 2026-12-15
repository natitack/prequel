/**
 * Tooltip on Base UI: hover and focus behaviour, automatic positioning and shortcut display.
 * Portals into `#app-portal-root` at `Z_TOOLTIP`, above dialogs and menus so it stays legible.
 */

import type { ReactNode } from 'react';
import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import { cva } from 'class-variance-authority';
import { cn } from '../lib/cn';
import { Z_TOOLTIP } from '../lib/z-index';
import { getPortalContainerRef } from '../lib/portal';
import { Kbd } from './Kbd';

// A label, not a panel, so it takes the control radius: a window radius reads as a lozenge.
export const tooltipVariants = cva([
  'px-2.5! py-1.5!',
  'bg-neutral-12 text-surface-page',
  'text-xs font-sans font-medium rounded-control shadow-overlay',
  'whitespace-nowrap pointer-events-none',
]);

// Square, with no radius: a rotated square's tip would be rounded away by any radius tier.
export const tooltipArrowVariants = cva(['h-2 w-2 rotate-45 bg-neutral-12']);

interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  position?: 'top' | 'bottom' | 'left' | 'right';
  delay?: number;
  shortcut?: string;
  disabled?: boolean;
  /**
   * Draws an arrow at the trigger. Off by default: the design system's tooltips are arrowless.
   */
  showArrow?: boolean;
}

export function Tooltip({
  content,
  children,
  position = 'top',
  delay = 300,
  shortcut,
  disabled = false,
  showArrow = false,
}: TooltipProps) {
  return (
    <BaseTooltip.Root disabled={disabled}>
      <BaseTooltip.Trigger delay={delay} closeDelay={0} render={<div className="inline-flex" />}>
        {children}
      </BaseTooltip.Trigger>
      <BaseTooltip.Portal container={getPortalContainerRef()}>
        <BaseTooltip.Positioner side={position} sideOffset={8}>
          <BaseTooltip.Popup className={cn(tooltipVariants())} style={{ zIndex: Z_TOOLTIP }}>
            {showArrow && <BaseTooltip.Arrow className={cn(tooltipArrowVariants())} />}
            <div className="flex items-center gap-2">
              <span>{content}</span>
              {shortcut && <Kbd variant="dark">{shortcut}</Kbd>}
            </div>
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}
