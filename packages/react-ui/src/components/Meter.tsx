/**
 * A measurement within a known range, built on Base UI's meter, not a progress bar.
 * Nothing here is underway. `tone` only paints; `valueText` carries the status in words.
 */

import { Meter as BaseMeter } from '@base-ui/react/meter';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

export const meterVariants = cva('flex w-full flex-col gap-1.5 font-sans');

export const meterTrackVariants = cva('w-full overflow-hidden rounded-full bg-surface-control', {
  variants: {
    size: {
      sm: 'h-1.5',
      md: 'h-2',
    },
  },
  defaultVariants: { size: 'md' },
});

export const meterIndicatorVariants = cva('rounded-full transition-colors', {
  variants: {
    tone: {
      neutral: 'bg-primary-9',
      warning: 'bg-warning-9',
      destructive: 'bg-destructive-9',
    },
  },
  defaultVariants: { tone: 'neutral' },
});

type MeterTone = NonNullable<VariantProps<typeof meterIndicatorVariants>['tone']>;
type MeterSize = NonNullable<VariantProps<typeof meterTrackVariants>['size']>;

interface MeterProps {
  value: number;
  min?: number;
  max?: number;
  label: string;
  /** Keep the label for screen readers only, where a heading beside it says the same. */
  hideLabel?: boolean;
  /**
   * Keeps the label and value for screen readers only, where a sentence already gives the figure.
   */
  hideText?: boolean;
  /** The value in words, shown and read out in place of the number. */
  valueText?: string;
  tone?: MeterTone;
  format?: Intl.NumberFormatOptions;
  size?: MeterSize;
  className?: string;
}

export function Meter({
  value,
  min = 0,
  max = 100,
  label,
  hideLabel = false,
  hideText = false,
  valueText,
  tone = 'neutral',
  format,
  size = 'md',
  className,
}: MeterProps) {
  return (
    <BaseMeter.Root
      value={value}
      min={min}
      max={max}
      format={format}
      getAriaValueText={valueText === undefined ? undefined : () => valueText}
      className={cn(meterVariants(), className)}
    >
      <div
        className={cn('flex items-baseline justify-between gap-3 text-sm', hideText && 'sr-only')}
      >
        <BaseMeter.Label className={cn('font-medium text-neutral-12', hideLabel && 'sr-only')}>
          {label}
        </BaseMeter.Label>
        <BaseMeter.Value className="tabular-nums text-neutral-11">
          {valueText === undefined ? undefined : () => valueText}
        </BaseMeter.Value>
      </div>
      <BaseMeter.Track className={cn(meterTrackVariants({ size }))}>
        <BaseMeter.Indicator className={cn(meterIndicatorVariants({ tone }))} />
      </BaseMeter.Track>
    </BaseMeter.Root>
  );
}

export type { MeterProps, MeterTone, MeterSize };
