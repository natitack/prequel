/**
 * A loading placeholder: a pulsing block that stands in for content that has not arrived.
 * `bg-neutral-4`, not a surface role, so it reads darker than the surface it sits on.
 */
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

export const skeletonVariants = cva('animate-pulse bg-neutral-4', {
  variants: {
    /**
     * The radius tier: `control` by default, `surface` for a card, `full` for an avatar.
     */
    radius: {
      control: 'rounded-control',
      surface: 'rounded-surface',
      full: 'rounded-full',
    },
  },
  defaultVariants: {
    radius: 'control',
  },
});

export interface SkeletonProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof skeletonVariants> {}

export function Skeleton({ radius, className, ...props }: SkeletonProps) {
  return (
    <div
      // Decoration: hidden from assistive tech. The loading state belongs on the region.
      aria-hidden="true"
      className={cn(skeletonVariants({ radius }), className)}
      {...props}
    />
  );
}
