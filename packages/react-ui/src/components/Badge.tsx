/** Inline status indicator with semantic colour variants. */

import { type ReactNode, isValidElement } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

// `dot` is a bullet and label, not a pill, so its inner styles are picked by the component body.
export const badgeVariants = cva('inline-flex items-center font-sans font-medium', {
  variants: {
    variant: {
      solid: 'gap-1 rounded-control border',
      outline: 'gap-1 rounded-control border',
      dot: 'gap-1.5',
    },
    // `draft` takes the yellow scale; `success` was removed, since it duplicated the accent.
    color: {
      accent: '',
      warning: '',
      error: '',
      info: '',
      draft: '',
      // A classification colour on the secondary scale: a `-3` tint, never a solid `-9` fill.
      category: '',
      neutral: '',
    },
    size: {
      sm: '',
      md: '',
    },
  },
  compoundVariants: [
    { variant: 'solid', size: 'sm', class: 'px-1.5 py-0.5 text-xs' },
    { variant: 'solid', size: 'md', class: 'px-2 py-0.5 text-sm' },
    { variant: 'outline', size: 'sm', class: 'px-1.5 py-0.5 text-xs' },
    { variant: 'outline', size: 'md', class: 'px-2 py-0.5 text-sm' },

    { variant: 'solid', color: 'accent', class: 'bg-primary-3 text-primary-11 border-primary-6' },
    {
      variant: 'solid',
      color: 'warning',
      class: 'bg-warning-3 text-warning-11 border-warning-6',
    },
    {
      variant: 'solid',
      color: 'error',
      class: 'bg-destructive-3 text-destructive-11 border-destructive-6',
    },
    { variant: 'solid', color: 'info', class: 'bg-info-3 text-info-11 border-info-6' },
    { variant: 'solid', color: 'draft', class: 'bg-yellow-3 text-yellow-11 border-yellow-6' },
    {
      variant: 'solid',
      color: 'category',
      class: 'bg-secondary-3 text-secondary-11 border-secondary-6',
    },
    {
      variant: 'solid',
      color: 'neutral',
      class: 'bg-surface-control text-neutral-11 border-border-structural',
    },

    {
      variant: 'outline',
      color: 'accent',
      class: 'bg-transparent text-primary-11 border-primary-7',
    },
    {
      variant: 'outline',
      color: 'warning',
      class: 'bg-transparent text-warning-11 border-warning-7',
    },
    {
      variant: 'outline',
      color: 'error',
      class: 'bg-transparent text-destructive-11 border-destructive-7',
    },
    {
      variant: 'outline',
      color: 'info',
      class: 'bg-transparent text-info-11 border-info-7',
    },
    {
      variant: 'outline',
      color: 'draft',
      class: 'bg-transparent text-yellow-11 border-yellow-7',
    },
    {
      variant: 'outline',
      color: 'category',
      class: 'bg-transparent text-secondary-11 border-secondary-7',
    },
    {
      variant: 'outline',
      color: 'neutral',
      class: 'bg-transparent text-neutral-11 border-border-interactive',
    },
  ],
  defaultVariants: {
    variant: 'solid',
    color: 'neutral',
    size: 'sm',
  },
});

// Dot circle, at step 9 of each semantic scale.
const dotCircleVariants = cva('w-2 h-2 rounded-full', {
  variants: {
    color: {
      accent: 'bg-primary-9',
      warning: 'bg-warning-9',
      error: 'bg-destructive-9',
      info: 'bg-info-9',
      draft: 'bg-yellow-9',
      // A separate CVA from `color`, so a colour missing here renders a dot-less badge.
      category: 'bg-secondary-9',
      neutral: 'bg-neutral-9',
    },
  },
  defaultVariants: { color: 'neutral' },
});

/** Gates the design-language warning below to development builds. */
const isDevelopment = (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV === true;

// Dot-variant label sizing (only applied when children are provided).
const dotLabelVariants = cva('font-medium', {
  variants: {
    size: {
      sm: 'px-1.5 py-0.5 text-xs',
      md: 'px-2 py-0.5 text-sm',
    },
  },
  defaultVariants: { size: 'sm' },
});

type BadgeCvaVariantProps = VariantProps<typeof badgeVariants>;
type BadgeVariant = NonNullable<BadgeCvaVariantProps['variant']>;
type BadgeColor = NonNullable<BadgeCvaVariantProps['color']>;
type BadgeSize = NonNullable<BadgeCvaVariantProps['size']>;

interface BadgeProps {
  children?: ReactNode;
  variant?: BadgeVariant;
  color?: BadgeColor;
  size?: BadgeSize;
  icon?: LucideIcon | ReactNode;
  className?: string;
}

const iconSizes: Record<BadgeSize, string> = {
  sm: 'w-3 h-3',
  md: 'w-3.5 h-3.5',
};

function renderIcon(icon: LucideIcon | ReactNode, sizeClass: string): ReactNode {
  if (!icon) return null;
  if (isValidElement(icon)) return icon;
  if (
    typeof icon === 'function' ||
    (typeof icon === 'object' && icon !== null && '$$typeof' in icon)
  ) {
    const IconComponent = icon as LucideIcon;
    return <IconComponent className={sizeClass} aria-hidden="true" />;
  }
  return icon;
}

export function Badge({
  children,
  variant = 'solid',
  color = 'neutral',
  size = 'sm',
  icon,
  className,
}: BadgeProps) {
  if (variant === 'dot') {
    // Status is colour plus a word: a bare dot is unreadable and silent to a screen reader.
    if (isDevelopment && !children) {
      console.warn(
        '[Badge] variant="dot" with no children communicates status by colour alone. ' +
          'Pass a label, or an aria-label on a wrapping element.'
      );
    }
    return (
      <span className={cn(badgeVariants({ variant, color, size }), className)}>
        <span className={cn(dotCircleVariants({ color }))} />
        {children && <span className={dotLabelVariants({ size })}>{children}</span>}
      </span>
    );
  }

  return (
    <span className={cn(badgeVariants({ variant, color, size }), className)}>
      {renderIcon(icon, iconSizes[size])}
      {children}
    </span>
  );
}

export type { BadgeProps, BadgeVariant, BadgeColor, BadgeSize };
