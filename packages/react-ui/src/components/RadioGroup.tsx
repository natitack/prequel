/**
 * One choice from a few, all visible, on Base UI's radio group. One Tab stop, at the checked item.
 * Arrow keys move and select within the group. `RadioGroup.Swatch` draws a choice, e.g. a colour.
 * It is named by `label` and painted through `style` or `className`.
 */

import { type CSSProperties, type ReactNode, useId } from 'react';
import { RadioGroup as BaseRadioGroup } from '@base-ui/react/radio-group';
import { Radio as BaseRadio } from '@base-ui/react/radio';
import { cva } from 'class-variance-authority';
import { cn } from '../lib/cn';

export const radioGroupVariants = cva('flex font-sans', {
  variants: {
    orientation: {
      vertical: 'flex-col',
      horizontal: 'flex-row flex-wrap gap-x-4',
    },
  },
  defaultVariants: { orientation: 'vertical' },
});

// The row is the hit target: 44px for touch, and the whole label is clickable.
export const radioGroupItemVariants = cva([
  'flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-neutral-12 md:min-h-8 pointer-coarse:min-h-11',
  'has-[[data-disabled]]:cursor-not-allowed has-[[data-disabled]]:opacity-50',
]);

export const radioVariants = cva([
  'flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
  'border border-border-interactive bg-surface-page transition-colors',
  'data-[checked]:border-primary-9 data-[checked]:bg-primary-9',
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
]);

// The hit target is wider than the disc and its ring, so the focus ring sits outside both.
export const radioSwatchVariants = cva([
  'group/swatch inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-full',
  'md:min-h-10 md:min-w-10 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
  'data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50',
]);

export const radioSwatchDiscVariants = cva([
  'block h-8 w-8 rounded-full ring-offset-2 ring-offset-surface-page',
  'group-data-[checked]/swatch:ring-2 group-data-[checked]/swatch:ring-neutral-12',
]);

interface RadioGroupProps<Value extends string = string> {
  value?: Value;
  defaultValue?: Value;
  onValueChange?: (value: Value) => void;
  disabled?: boolean;
  orientation?: 'vertical' | 'horizontal';
  name?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  children: ReactNode;
  className?: string;
}

interface RadioGroupItemProps {
  value: string;
  disabled?: boolean;
  /** A second line under the label, read after it. */
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}

interface RadioGroupSwatchProps {
  value: string;
  /** The accessible name: a swatch has no text of its own. */
  label: string;
  disabled?: boolean;
  style?: CSSProperties;
  className?: string;
  children?: ReactNode;
}

function RadioGroupItem({
  value,
  disabled,
  description,
  children,
  className,
}: RadioGroupItemProps) {
  const labelId = useId();
  const descriptionId = useId();
  return (
    <label className={cn(radioGroupItemVariants(), className)}>
      {/* Named explicitly: inside a `Field` the radio would otherwise take the
          field's label, and every item would read the same. */}
      <BaseRadio.Root
        value={value}
        disabled={disabled}
        aria-labelledby={labelId}
        aria-describedby={description === undefined ? undefined : descriptionId}
        className={cn(radioVariants())}
      >
        <BaseRadio.Indicator className="h-2 w-2 rounded-full bg-primary-foreground" />
      </BaseRadio.Root>
      <span className="min-w-0">
        <span id={labelId}>{children}</span>
        {description !== undefined && (
          <span id={descriptionId} className="block text-xs text-neutral-11">
            {description}
          </span>
        )}
      </span>
    </label>
  );
}

function RadioGroupSwatch({
  value,
  label,
  disabled,
  style,
  className,
  children,
}: RadioGroupSwatchProps) {
  return (
    <BaseRadio.Root
      value={value}
      disabled={disabled}
      aria-label={label}
      className={cn(radioSwatchVariants())}
    >
      <span className={cn(radioSwatchDiscVariants(), className)} style={style}>
        {children}
      </span>
    </BaseRadio.Root>
  );
}

interface RadioGroupComponent {
  <Value extends string = string>(props: RadioGroupProps<Value>): React.JSX.Element;
  Item: typeof RadioGroupItem;
  Swatch: typeof RadioGroupSwatch;
}

function RadioGroupRoot<Value extends string = string>({
  onValueChange,
  orientation = 'vertical',
  className,
  ...props
}: RadioGroupProps<Value>) {
  return (
    <BaseRadioGroup<Value>
      {...props}
      onValueChange={(next) => onValueChange?.(next)}
      aria-orientation={orientation}
      className={cn(radioGroupVariants({ orientation }), className)}
    />
  );
}

export const RadioGroup = RadioGroupRoot as unknown as RadioGroupComponent;
RadioGroup.Item = RadioGroupItem;
RadioGroup.Swatch = RadioGroupSwatch;

export type { RadioGroupProps, RadioGroupItemProps, RadioGroupSwatchProps };
