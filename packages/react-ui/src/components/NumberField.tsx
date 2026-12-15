/**
 * A number the user types or steps: an input between decrement and increment buttons, built on
 * Base UI's number field, which owns parsing, clamping, formatting and the keyboard.
 * `onValueChange` fires on every step; `onValueCommitted` once the value settles, to save from.
 */

import { useReducer } from 'react';
import { NumberField as BaseNumberField } from '@base-ui/react/number-field';
import { Minus, Plus } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

// The group's one border covers three parts, so each focus ring is inset, not outset.
export const numberFieldVariants = cva([
  'inline-flex items-stretch overflow-hidden font-sans',
  'rounded-control border border-border-interactive bg-surface-page text-neutral-12',
  'data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50',
]);

// A 44px square for touch (WCAG 2.5.5), the size's own height for a mouse from `md`.
export const numberFieldButtonVariants = cva(
  [
    'inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center',
    'text-neutral-11 transition-colors hover:bg-surface-control hover:text-neutral-12',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-8',
    'data-[disabled]:pointer-events-none',
  ],
  {
    variants: {
      size: {
        sm: 'md:min-h-8 md:min-w-8 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
        md: 'md:min-h-10 md:min-w-10 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
      },
    },
    defaultVariants: { size: 'md' },
  }
);

// `text-base` below `md` is the 16px floor that stops iOS zooming on focus.
export const numberFieldInputVariants = cva(
  [
    'w-16 min-w-0 border-x border-border-structural bg-transparent px-1 text-center text-base tabular-nums',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-8',
  ],
  {
    variants: {
      size: {
        sm: 'md:text-sm',
        md: '',
      },
    },
    defaultVariants: { size: 'md' },
  }
);

type NumberFieldSize = NonNullable<VariantProps<typeof numberFieldButtonVariants>['size']>;

interface NumberFieldProps {
  value: number | null;
  onValueChange?: (value: number | null) => void;
  /** Once the value settles: on blur after typing, or on a button or key step. */
  onValueCommitted?: (value: number | null) => void;
  /** Whether an empty field is a value, reported as `null`. Default `false`. */
  allowEmpty?: boolean;
  min?: number;
  max?: number;
  step?: number;
  format?: Intl.NumberFormatOptions;
  disabled?: boolean;
  size?: NumberFieldSize;
  /** Names the input when no label is associated with it; the buttons name themselves after it. */
  'aria-label'?: string;
  id?: string;
  name?: string;
  className?: string;
}

export function NumberField({
  value,
  onValueChange,
  onValueCommitted,
  allowEmpty = false,
  min,
  max,
  step = 1,
  format,
  disabled = false,
  size = 'md',
  'aria-label': ariaLabel,
  id,
  name,
  className,
}: NumberFieldProps) {
  const subject = ariaLabel === undefined ? '' : ` ${ariaLabel}`;
  // Base UI re-formats the input from `value` only on renders it starts itself. Left empty or
  // unparsable, nothing re-renders, so the blur forces one, which puts `value` back on screen.
  const [, resync] = useReducer((count: number) => count + 1, 0);
  return (
    <BaseNumberField.Root
      value={value}
      onValueChange={(next, details) => {
        // A cancelled clear is never stored and, on blur, never committed.
        if (next === null && !allowEmpty) details.cancel();
        else onValueChange?.(next);
      }}
      onValueCommitted={(next) => onValueCommitted?.(next)}
      min={min}
      max={max}
      step={step}
      format={format}
      disabled={disabled}
      id={id}
      name={name}
      className="inline-flex"
    >
      <BaseNumberField.Group className={cn(numberFieldVariants(), className)}>
        <BaseNumberField.Decrement
          aria-label={`Decrease${subject}`}
          className={cn(numberFieldButtonVariants({ size }))}
        >
          <Minus className="h-4 w-4" aria-hidden />
        </BaseNumberField.Decrement>
        <BaseNumberField.Input
          aria-label={ariaLabel}
          className={cn(numberFieldInputVariants({ size }))}
          onBlur={() => resync()}
        />
        <BaseNumberField.Increment
          aria-label={`Increase${subject}`}
          className={cn(numberFieldButtonVariants({ size }))}
        >
          <Plus className="h-4 w-4" aria-hidden />
        </BaseNumberField.Increment>
      </BaseNumberField.Group>
    </BaseNumberField.Root>
  );
}

export type { NumberFieldProps, NumberFieldSize };
