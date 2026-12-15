/**
 * An alert in four semantic tones, matching `Badge`'s colour axis (rule 7 of
 * `docs/DESIGN-LANGUAGE.md`). Four tones rather than shadcn's two, so consumers do not break.
 */

import { type ReactNode } from 'react';
import { AlertCircle, FileText, Info, AlertTriangle, X } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { IconButton } from './IconButton';
import { cn } from '../lib/cn';

// One intent, one scale: `warning` paints the warning scale, and `draft` alone owns yellow.
export const alertVariants = cva(
  ['flex items-start gap-3 font-sans', 'p-3 sm:p-4 rounded-surface border'],
  {
    variants: {
      variant: {
        info: 'bg-info-3 text-info-11 border-info-6',
        warning: 'bg-warning-3 text-warning-11 border-warning-6',
        error: 'bg-destructive-3 text-destructive-11 border-destructive-6',
        draft: 'bg-yellow-3 text-yellow-11 border-yellow-6',
      },
    },
    defaultVariants: {
      variant: 'info',
    },
  }
);

type AlertCvaVariantProps = VariantProps<typeof alertVariants>;
type AlertVariant = NonNullable<AlertCvaVariantProps['variant']>;

interface AlertProps {
  variant?: AlertVariant;
  children: ReactNode;
  className?: string;
  icon?: boolean;
  /** Renders a dismiss button at the end. The caller owns whether the alert shows. */
  onDismiss?: () => void;
  dismissLabel?: string;
  /** `status` waits its turn with a screen reader, for a notice already there on load. */
  role?: 'alert' | 'status';
}

const variantIcons: Record<AlertVariant, typeof Info> = {
  info: Info,
  warning: AlertTriangle,
  error: AlertCircle,
  draft: FileText,
};

export function Alert({
  variant = 'info',
  children,
  className,
  icon = true,
  onDismiss,
  dismissLabel = 'Dismiss',
  role = 'alert',
}: AlertProps) {
  const Icon = variantIcons[variant];

  return (
    <div className={cn(alertVariants({ variant }), className)} role={role}>
      {icon && <Icon className="w-5 h-5 shrink-0 mt-0.5" />}
      <div className="flex-1 min-w-0 break-words">{children}</div>
      {onDismiss && (
        // Negative margins keep the 44px target from growing the alert.
        <IconButton
          label={dismissLabel}
          icon={X}
          size="sm"
          variant="ghost"
          color="neutral"
          className="-my-2 -me-2 shrink-0 text-current"
          onClick={onDismiss}
        />
      )}
    </div>
  );
}

export type { AlertProps, AlertVariant };
