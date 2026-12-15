/**
 * A keyboard shortcut key, in a light content style or a dark tooltip style.
 */

import type { ReactNode } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

// `font-mono` is the face; `font-sans` stays as a fallback so the page face reaches other children.
export const kbdVariants = cva('px-1.5 py-0.5 rounded-control font-sans font-mono', {
  variants: {
    variant: {
      light: 'bg-surface-control border border-border-structural text-neutral-11',
      dark: 'bg-neutral-11 text-surface-page',
    },
    size: {
      sm: '',
      md: '',
    },
  },
  compoundVariants: [
    { variant: 'light', size: 'sm', class: 'text-xs' },
    { variant: 'light', size: 'md', class: 'text-sm' },
    { variant: 'dark', size: 'sm', class: 'text-[10px]' },
    { variant: 'dark', size: 'md', class: 'text-xs' },
  ],
  defaultVariants: {
    variant: 'light',
    size: 'sm',
  },
});

type KbdCvaVariantProps = VariantProps<typeof kbdVariants>;
type KbdVariant = NonNullable<KbdCvaVariantProps['variant']>;
type KbdSize = NonNullable<KbdCvaVariantProps['size']>;

interface KbdProps {
  children: ReactNode;
  variant?: KbdVariant;
  size?: KbdSize;
  className?: string;
}

export function Kbd({ children, variant = 'light', size = 'sm', className }: KbdProps) {
  return <kbd className={cn(kbdVariants({ variant, size }), className)}>{children}</kbd>;
}

export type { KbdProps, KbdVariant, KbdSize };
