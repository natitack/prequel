/**
 * A row of two-state buttons sharing one value: a pill track with the pressed item as its thumb.
 * One Tab stop, at the pressed item; arrows move within. One pressed item, unless `multiple`.
 */

import type { ComponentProps, ReactNode } from 'react';
import { ToggleGroup as BaseToggleGroup } from '@base-ui/react/toggle-group';
import { Toggle as BaseToggle } from '@base-ui/react/toggle';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

// The pressed item separates tonally: a border would shift every sibling 1px on each change.
export const toggleGroupVariants = cva(
  'inline-flex flex-wrap gap-1 rounded-control bg-surface-control p-1'
);

export const toggleGroupItemVariants = cva(
  [
    'flex items-center gap-1.5 rounded-control font-medium transition-colors',
    // `ring-inset` keeps the ring from being clipped by the track's rounding.
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-8',
    'disabled:cursor-not-allowed disabled:opacity-50',
  ].join(' '),
  {
    variants: {
      // The 44px touch floor; the `md:` heights are a mouse's.
      size: {
        sm: 'justify-center px-2.5 py-1 text-sm min-h-11 min-w-11 md:min-h-7 md:min-w-0 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
        md: 'justify-center px-3 py-1.5 text-sm min-h-11 min-w-11 md:min-h-8 md:min-w-0 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
      },
      pressed: {
        true: 'bg-surface-page text-neutral-12',
        false: 'text-neutral-11 hover:text-neutral-12',
      },
    },
    defaultVariants: { size: 'md', pressed: false },
  }
);

type ToggleGroupSize = NonNullable<VariantProps<typeof toggleGroupItemVariants>['size']>;

type ToggleGroupProps<Value extends string = string> = Pick<
  BaseToggleGroup.Props<Value>,
  | 'value'
  | 'defaultValue'
  | 'onValueChange'
  | 'multiple'
  | 'disabled'
  | 'orientation'
  | 'loopFocus'
  | 'aria-label'
  | 'aria-labelledby'
> & {
  children: ReactNode;
  className?: string;
};

type ToggleGroupItemProps = Omit<
  ComponentProps<'button'>,
  'value' | 'className' | 'type' | 'form' | 'ref'
> & {
  value: string;
  size?: ToggleGroupSize;
  className?: string;
};

function ToggleGroupItem({ size, className, ...props }: ToggleGroupItemProps) {
  return (
    <BaseToggle
      {...props}
      // Roving focus starts on this attribute, so Tab enters at the pressed item.
      render={(buttonProps, state) => (
        <button {...buttonProps} data-composite-item-active={state.pressed ? '' : undefined} />
      )}
      className={(state) =>
        cn(toggleGroupItemVariants({ size, pressed: state.pressed }), className)
      }
    />
  );
}

interface ToggleGroupComponent {
  <Value extends string = string>(props: ToggleGroupProps<Value>): React.JSX.Element;
  Item: typeof ToggleGroupItem;
}

function ToggleGroupRoot<Value extends string = string>({
  className,
  ...props
}: ToggleGroupProps<Value>) {
  return <BaseToggleGroup {...props} className={cn(toggleGroupVariants(), className)} />;
}

export const ToggleGroup = ToggleGroupRoot as unknown as ToggleGroupComponent;
ToggleGroup.Item = ToggleGroupItem;

export type { ToggleGroupProps, ToggleGroupItemProps, ToggleGroupSize };
