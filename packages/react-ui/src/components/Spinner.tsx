import type { AriaRole } from 'react';
import { Loader2 } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

export const spinnerVariants = cva('animate-spin text-primary-9', {
  variants: {
    size: {
      sm: 'w-4 h-4',
      md: 'w-6 h-6',
      lg: 'w-8 h-8',
    },
  },
  defaultVariants: {
    size: 'md',
  },
});

type SpinnerCvaVariantProps = VariantProps<typeof spinnerVariants>;
type SpinnerSize = NonNullable<SpinnerCvaVariantProps['size']>;

interface SpinnerProps {
  size?: SpinnerSize;
  className?: string;
  /**
   * Announced by assistive tech: set, it gives the spinner `role="status"` so loading is read.
   * Omit it for a decorative spinner next to labelled text.
   */
  'aria-label'?: string;
  'aria-hidden'?: boolean;
  role?: AriaRole;
}

export function Spinner({
  size = 'md',
  className,
  role,
  'aria-label': ariaLabel,
  'aria-hidden': ariaHidden,
}: SpinnerProps) {
  // Pass no `aria-hidden` key when decorative: an explicit undefined overrides lucide's default.
  const a11y: { role?: AriaRole; 'aria-label'?: string; 'aria-hidden'?: boolean } = {};
  if (ariaLabel !== undefined) {
    // Labelled: expose the role and un-hide, since lucide hides by default.
    a11y['aria-label'] = ariaLabel;
    a11y.role = role ?? 'status';
    a11y['aria-hidden'] = ariaHidden ?? false;
  } else {
    if (role !== undefined) a11y.role = role;
    if (ariaHidden !== undefined) a11y['aria-hidden'] = ariaHidden;
  }
  return <Loader2 className={cn(spinnerVariants({ size }), className)} {...a11y} />;
}

export type { SpinnerProps, SpinnerSize };
