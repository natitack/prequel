/**
 * Compound card: `Card`, with optional `CardHeader`, `CardContent` and `CardFooter`.
 */

import type { HTMLAttributes, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

// Design rules in packages/react-ui/docs/DESIGN-LANGUAGE.md: a card in document flow casts no
// shadow, so `elevated` is deprecated and renders as `default`. `subtle` separates tonally.
export const cardVariants = cva(['border font-sans transition-[border-color]'], {
  variants: {
    variant: {
      default: 'bg-surface-page border-border-structural',
      /** @deprecated Renders as `default` — see rule 3. */
      elevated: 'bg-surface-page border-border-structural',
      subtle: 'bg-surface-chrome border-border-structural',
    },
    size: {
      sm: 'p-3 sm:p-4',
      md: 'p-4 sm:p-6',
      lg: 'p-6 sm:p-8',
    },
    radius: {
      md: 'rounded-control',
      lg: 'rounded-surface',
      xl: 'rounded-window',
    },
  },
  defaultVariants: {
    variant: 'default',
    size: 'md',
    radius: 'lg',
  },
});

export const cardHeaderVariants = cva(['flex items-center gap-3 mb-4']);

export const cardContentVariants = cva(['']);

export const cardFooterVariants = cva(['mt-4 pt-4 border-t border-border-structural']);

// `CardAction` is composed inside `CardHeader`; `ml-auto` pins it to the trailing edge.
export const cardActionVariants = cva(['ml-auto self-start']);

// Icon tiles are control-scale, hence `rounded-control`; `draft` sits on the yellow scale.
export const cardHeaderIconVariants = cva(['p-2 rounded-control'], {
  variants: {
    iconColor: {
      accent: 'bg-primary-3 text-primary-11',
      info: 'bg-info-3 text-info-11',
      warning: 'bg-warning-3 text-warning-11',
      error: 'bg-destructive-3 text-destructive-11',
      draft: 'bg-yellow-3 text-yellow-11',
    },
  },
  defaultVariants: {
    iconColor: 'accent',
  },
});

type CardCvaVariantProps = VariantProps<typeof cardVariants>;
type CardVariant = NonNullable<CardCvaVariantProps['variant']>;
type CardSize = NonNullable<CardCvaVariantProps['size']>;
type CardRadius = NonNullable<CardCvaVariantProps['radius']>;
type IconColor = NonNullable<VariantProps<typeof cardHeaderIconVariants>['iconColor']>;

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  size?: CardSize;
  radius?: CardRadius;
  children: ReactNode;
}

interface CardHeaderProps {
  children: ReactNode;
  icon?: LucideIcon;
  iconColor?: IconColor;
  className?: string;
}

interface CardContentProps {
  children: ReactNode;
  className?: string;
}

interface CardFooterProps {
  children: ReactNode;
  className?: string;
}

interface CardActionProps {
  children: ReactNode;
  className?: string;
}

export function CardHeader({
  children,
  icon: Icon,
  iconColor = 'accent',
  className,
}: CardHeaderProps) {
  return (
    <div className={cn(cardHeaderVariants(), className)}>
      {Icon && (
        <div className={cn(cardHeaderIconVariants({ iconColor }))}>
          <Icon className="w-5 h-5" aria-hidden="true" />
        </div>
      )}
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}

export function CardContent({ children, className }: CardContentProps) {
  return <div className={cn(cardContentVariants(), className)}>{children}</div>;
}

export function CardFooter({ children, className }: CardFooterProps) {
  return <div className={cn(cardFooterVariants(), className)}>{children}</div>;
}

export function CardAction({ children, className }: CardActionProps) {
  return <div className={cn(cardActionVariants(), className)}>{children}</div>;
}

export function Card({
  variant = 'default',
  size = 'md',
  radius = 'lg',
  className,
  children,
  ...props
}: CardProps) {
  return (
    <div className={cn(cardVariants({ variant, size, radius }), className)} {...props}>
      {children}
    </div>
  );
}

export type {
  CardProps,
  CardVariant,
  CardSize,
  CardRadius,
  IconColor,
  CardHeaderProps,
  CardContentProps,
  CardFooterProps,
  CardActionProps,
};
