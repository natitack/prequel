/**
 * Toggle switch on Base UI, with keyboard interaction and form integration.
 */

import { Switch as BaseSwitch } from '@base-ui/react/switch';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

// `switchVariants` is the hit target: the 44px touch floor, painting nothing.
// `switchTrackVariants` is the visible pill at its designed size. The floor stays off it, or
// a phone would draw a 44px-tall pill. The focus ring is drawn around the track.
export const switchVariants = cva(
  [
    'group/switch relative inline-flex items-center justify-center shrink-0',
    'min-h-11 md:min-h-0 pointer-coarse:min-h-11',
    'focus-visible:outline-none',
    'data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed',
  ].join(' ')
);

export const switchTrackVariants = cva(
  [
    'inline-flex items-center shrink-0',
    'rounded-full',
    'transition-colors',
    'group-data-[checked]/switch:bg-primary-9 group-data-[unchecked]/switch:bg-neutral-6',
    'group-focus-visible/switch:ring-2 group-focus-visible/switch:ring-offset-2 group-focus-visible/switch:ring-primary-8',
  ].join(' '),
  {
    variants: {
      size: {
        sm: 'w-8 h-5',
        md: 'w-10 h-6',
        lg: 'w-12 h-7',
      },
    },
    defaultVariants: {
      size: 'md',
    },
  }
);

// The thumb rides inside the track in flow and carries no shadow; its position is the state.
// Off and on leave the gap the track's height leaves above and below, or it reads as half on.
export const switchThumbVariants = cva(
  ['block rounded-full bg-white', 'transition-transform'].join(' '),
  {
    variants: {
      size: {
        sm: 'w-3.5 h-3.5 translate-x-0.75 data-[checked]:translate-x-3.75',
        md: 'w-4.5 h-4.5 translate-x-0.75 data-[checked]:translate-x-4.75',
        lg: 'w-6 h-6 translate-x-0.5 data-[checked]:translate-x-5.5',
      },
    },
    defaultVariants: {
      size: 'md',
    },
  }
);

type SwitchCvaVariantProps = VariantProps<typeof switchTrackVariants>;
type SwitchSize = NonNullable<SwitchCvaVariantProps['size']>;

interface SwitchProps {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  size?: SwitchSize;
  className?: string;
  id?: string;
  name?: string;
}

// Standalone control with no wrapping `<label>`; compose one with `<label htmlFor={id}>`.
export function Switch({
  checked,
  defaultChecked,
  onCheckedChange,
  disabled = false,
  size = 'md',
  className = '',
  id,
  name,
}: SwitchProps) {
  return (
    <BaseSwitch.Root
      checked={checked}
      defaultChecked={defaultChecked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      id={id}
      name={name}
      // A drawer's swipe takes the pointer on a press it does not know as a control, so a mouse
      // click inside one would never reach this.
      data-base-ui-swipe-ignore=""
      className={cn(switchVariants(), className)}
    >
      <span className={cn(switchTrackVariants({ size }))}>
        <BaseSwitch.Thumb className={cn(switchThumbVariants({ size }))} />
      </span>
    </BaseSwitch.Root>
  );
}

export type { SwitchProps, SwitchSize };
