import { Input as BaseInput } from '@base-ui/react/input';
import { type InputHTMLAttributes, type Ref } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

// Size tokens mirror `Button`, so Input, Select and Textarea line up on forms.
// Invalid is `data-[invalid]` or `aria-invalid`, so unwired consumers still get the ring.
export const inputVariants = cva(
  [
    'w-full font-sans',
    'bg-surface-page border border-border-interactive rounded-control',
    'text-neutral-12 placeholder:text-neutral-9',
    'transition-colors',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8 focus-visible:border-primary-8',
    'disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-surface-control',
  ].join(' '),
  {
    variants: {
      // `min-h-11` is the 44px touch target; `md:min-h-*` lets a mouse shrink it.
      size: {
        sm: 'px-[var(--density-pad-input-x)] py-[var(--density-pad-input-y)] text-base min-h-11 md:text-sm md:min-h-8 pointer-coarse:min-h-11',
        md: 'px-[var(--density-pad-input-x)] py-[var(--density-pad-input-y)] text-base min-h-11 md:min-h-10 pointer-coarse:min-h-11',
        lg: 'px-[var(--density-pad-input-x)] py-[var(--density-pad-input-y)] text-lg min-h-12',
      },
      // The ring stays `primary-8` in every state; invalid is carried by the border alone.
      invalid: {
        true: 'border-destructive-9 focus-visible:border-destructive-8 data-[invalid]:border-destructive-9 aria-invalid:border-destructive-9',
        false: 'data-[invalid]:border-destructive-9 aria-invalid:border-destructive-9',
      },
    },
    defaultVariants: {
      size: 'md',
      invalid: false,
    },
  }
);

type InputCvaVariantProps = VariantProps<typeof inputVariants>;
type InputSize = NonNullable<InputCvaVariantProps['size']>;

interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  scale?: InputSize;
  ref?: Ref<HTMLInputElement>;
}

export function Input({
  scale = 'md',
  className = '',
  ref,
  children: _children, // Input elements take no children.
  formAction,
  ...props
}: InputProps) {
  // Derive invalid from `aria-invalid`, so styling matches however validation is wired.
  const invalid =
    props['aria-invalid'] === true ||
    props['aria-invalid'] === 'true' ||
    (typeof props['aria-invalid'] === 'string' && props['aria-invalid'] !== 'false');

  return (
    <BaseInput
      ref={ref}
      className={cn(inputVariants({ size: scale, invalid }), className)}
      formAction={typeof formAction === 'string' ? formAction : undefined}
      {...props}
    />
  );
}

export type { InputProps, InputSize };
