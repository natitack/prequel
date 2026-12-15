/**
 * Checkbox on Base UI: checked, unchecked and indeterminate states, with form integration.
 */

import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox';
import { Check, Minus } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

// `checkboxVariants` is the hit target: the touch floor, painting nothing.
// `checkboxBoxVariants` is the drawn square at its designed size, whose size axis mirrors `Button`
// and `Input` so forms line up. The floor stays off it, or a phone would draw a 44px square.
export const checkboxVariants = cva(
  [
    'group/checkbox relative inline-flex items-center justify-center shrink-0',
    'focus-visible:outline-none',
    'data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed',
  ].join(' '),
  {
    variants: {
      size: {
        sm: 'min-h-11 md:min-h-0 min-w-11 md:min-w-0 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
        md: 'min-h-11 md:min-h-0 min-w-11 md:min-w-0 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
        lg: 'min-h-12 md:min-h-0 min-w-12 md:min-w-0 pointer-coarse:min-h-12 pointer-coarse:min-w-12',
      },
    },
    defaultVariants: {
      size: 'md',
    },
  }
);

export const checkboxBoxVariants = cva(
  [
    'flex items-center justify-center shrink-0',
    'rounded-control border border-border-interactive',
    'transition-colors',
    'bg-surface-page',
    'group-data-[checked]/checkbox:bg-primary-9 group-data-[checked]/checkbox:border-primary-9',
    'group-data-[indeterminate]/checkbox:bg-primary-9 group-data-[indeterminate]/checkbox:border-primary-9',
    'group-focus-visible/checkbox:ring-2 group-focus-visible/checkbox:ring-offset-2 group-focus-visible/checkbox:ring-primary-8',
  ].join(' '),
  {
    variants: {
      size: {
        sm: 'w-4 h-4',
        md: 'w-5 h-5',
        lg: 'w-6 h-6',
      },
    },
    defaultVariants: {
      size: 'md',
    },
  }
);

// Glyph sized down so it sits inside the square without touching the border.
const indicatorIconSizes = {
  sm: 'w-3 h-3',
  md: 'w-3.5 h-3.5',
  lg: 'w-4 h-4',
} as const;

type CheckboxCvaVariantProps = VariantProps<typeof checkboxBoxVariants>;
type CheckboxSize = NonNullable<CheckboxCvaVariantProps['size']>;

interface CheckboxProps {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  indeterminate?: boolean;
  size?: CheckboxSize;
  className?: string;
  /** HTML id — pair with a sibling `<label htmlFor>` to add a label */
  id?: string;
  name?: string;
}

// No wrapping `<label>`: compose one with `<label htmlFor={id}>`, as shadcn and Radix do.
export function Checkbox({
  checked,
  defaultChecked,
  onCheckedChange,
  disabled = false,
  indeterminate = false,
  size = 'md',
  className = '',
  id,
  name,
}: CheckboxProps) {
  return (
    <BaseCheckbox.Root
      checked={checked}
      defaultChecked={defaultChecked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      indeterminate={indeterminate}
      id={id}
      name={name}
      // A drawer's swipe takes the pointer on a press it does not know as a control, so a mouse
      // click inside one would never reach this.
      data-base-ui-swipe-ignore=""
      className={cn(checkboxVariants({ size }), className)}
    >
      <span className={checkboxBoxVariants({ size })}>
        <BaseCheckbox.Indicator className="flex items-center justify-center text-primary-foreground">
          {indeterminate ? (
            <Minus className={indicatorIconSizes[size]} />
          ) : (
            <Check className={indicatorIconSizes[size]} />
          )}
        </BaseCheckbox.Indicator>
      </span>
    </BaseCheckbox.Root>
  );
}

export type { CheckboxProps, CheckboxSize };
