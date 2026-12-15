/**
 * A visual divider on Base UI with `role="separator"` semantics, unless decorative.
 */

import { Separator as BaseSeparator } from '@base-ui/react/separator';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

export const separatorVariants = cva('', {
  variants: {
    orientation: {
      horizontal: 'w-full border-t',
      vertical: 'h-full border-l',
    },
    color: {
      neutral: 'border-border-structural',
      accent: 'border-primary-6',
      muted: 'border-neutral-4',
    },
  },
  defaultVariants: {
    orientation: 'horizontal',
    color: 'neutral',
  },
});

type SeparatorCvaVariantProps = VariantProps<typeof separatorVariants>;
type SeparatorOrientation = NonNullable<SeparatorCvaVariantProps['orientation']>;
type SeparatorColor = NonNullable<SeparatorCvaVariantProps['color']>;

interface SeparatorProps {
  orientation?: SeparatorOrientation;
  color?: SeparatorColor;
  /**
   * Purely decorative: renders `role="none"` and leaves the accessibility tree. Default `false`,
   * which keeps the semantic separator that existing consumers already rely on.
   */
  decorative?: boolean;
  className?: string;
}

export function Separator({
  orientation = 'horizontal',
  color = 'neutral',
  decorative = false,
  className,
}: SeparatorProps) {
  const classes = cn(separatorVariants({ orientation, color }), className);
  if (decorative) {
    // Presentational divider — kept out of the accessibility tree.
    return <div role="none" data-orientation={orientation} className={classes} />;
  }
  return <BaseSeparator orientation={orientation} className={classes} />;
}

export type { SeparatorProps, SeparatorOrientation, SeparatorColor };
