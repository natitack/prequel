/**
 * The ⓘ beside a heading: a caveat or how-it-works, one tap away. A `Popover`, not a `Tooltip`,
 * since its text must be selectable and phones have no hover.
 */

import type { ReactNode } from 'react';
import { Info } from 'lucide-react';
import { cva } from 'class-variance-authority';
import { IconButton } from './IconButton';
import { Popover } from './Popover';
import { cn } from '../lib/cn';

export const infoTipContentVariants = cva('max-w-xs space-y-2 p-3 text-sm text-neutral-11');

export interface InfoTipProps {
  label: string;
  children: ReactNode;
  position?: 'top' | 'bottom' | 'left' | 'right';
  className?: string;
}

export function InfoTip({ label, children, position = 'bottom', className }: InfoTipProps) {
  return (
    <Popover
      position={position}
      align="start"
      content={<div className={cn(infoTipContentVariants())}>{children}</div>}
    >
      <IconButton
        label={label}
        icon={Info}
        size="sm"
        variant="ghost"
        color="neutral"
        className={cn('text-neutral-10', className)}
      />
    </Popover>
  );
}
