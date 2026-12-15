/**
 * A square icon-only `Button`: `label` becomes `aria-label`, since an icon has no text to announce.
 */

import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Button, type ButtonProps } from './Button';
import { cn } from '../lib/cn';

export const iconButtonVariants = cva('', {
  variants: {
    size: {
      sm: 'min-h-11 min-w-11 md:min-h-8 md:min-w-8 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
      md: 'min-h-11 min-w-11 md:min-h-10 md:min-w-10 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
      lg: 'min-h-12 min-w-12',
    },
  },
  defaultVariants: {
    size: 'md',
  },
});

type IconButtonCvaProps = VariantProps<typeof iconButtonVariants>;

export type IconButtonSize = NonNullable<IconButtonCvaProps['size']>;

export interface IconButtonProps extends Omit<
  ButtonProps,
  'size' | 'leftIcon' | 'rightIcon' | 'fullWidth' | 'children' | 'aria-label'
> {
  /** Required accessible name, not a native `title` tooltip. */
  label: string;
  icon: LucideIcon | ReactNode;
  size?: IconButtonSize;
  /** Words beside the glyph from `md` up. `label` is still what is announced. */
  text?: ReactNode;
}

const isDevelopment = (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV === true;

const withText = 'gap-2 md:px-[var(--density-pad-button-x)]';

export function IconButton({
  label,
  icon,
  size = 'md',
  text,
  className,
  ...props
}: IconButtonProps) {
  if (isDevelopment && label.trim() === '') {
    console.warn(
      '[IconButton] `label` is empty, so the control has no accessible name. ' +
        'An icon-only button is silent to a screen reader without one.'
    );
  }

  return (
    <Button
      {...props}
      // `cn()` lets `md:min-h-8` beat `size="icon"`'s `md:min-h-10`; a test pins that merge.
      size="icon"
      aria-label={label}
      leftIcon={icon}
      className={cn(
        iconButtonVariants({ size }),
        text !== undefined && withText,
        text !== undefined && size === 'sm' && 'md:text-sm',
        className
      )}
    >
      {text !== undefined && <span className="hidden md:inline">{text}</span>}
    </Button>
  );
}
