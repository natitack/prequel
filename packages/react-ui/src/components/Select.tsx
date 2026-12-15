/**
 * A listbox-style select on Base UI: a portalled popup with keyboard nav and type-ahead,
 * in a shadcn-style compound API. Pass `items` so the closed trigger can show the label.
 */

import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { Select as BaseSelect } from '@base-ui/react/select';
import { ChevronDown, Check } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';
import { Z_LISTBOX } from '../lib/z-index';
import { getPortalContainerRef } from '../lib/portal';

// Trigger inherits Input's sizing (per-axis density padding + WCAG touch floor).
export const selectTriggerVariants = cva(
  [
    'inline-flex w-full items-center justify-between gap-2 font-sans',
    'bg-surface-page border border-border-interactive rounded-control',
    'text-left text-neutral-12',
    'transition-colors',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8 focus-visible:border-primary-8',
    'data-[popup-open]:border-primary-8',
    'data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed data-[disabled]:bg-surface-control',
  ].join(' '),
  {
    variants: {
      scale: {
        sm: 'px-[var(--density-pad-input-x)] py-[var(--density-pad-input-y)] text-base min-h-11 md:text-sm md:min-h-8 pointer-coarse:min-h-11',
        md: 'px-[var(--density-pad-input-x)] py-[var(--density-pad-input-y)] text-base min-h-11 md:min-h-10 pointer-coarse:min-h-11',
        lg: 'px-[var(--density-pad-input-x)] py-[var(--density-pad-input-y)] text-lg min-h-12',
      },
      invalid: {
        true: 'border-destructive-9 focus-visible:ring-destructive-8 focus-visible:border-destructive-8 aria-invalid:border-destructive-9',
        false: '',
      },
    },
    defaultVariants: {
      scale: 'md',
      invalid: false,
    },
  }
);

export const selectContentVariants = cva([
  'max-h-[min(24rem,var(--available-height))] min-w-[var(--anchor-width)] overflow-y-auto',
  'rounded-window border border-border-structural bg-surface-page py-1 shadow-overlay font-sans',
]);

export const selectItemVariants = cva([
  // `min-h-11` is the WCAG 2.5.5 floor: below `md` the density row is 32px, so min-height wins.
  // `md:min-h-0` hands the height back to the density preference for a mouse.
  'relative mx-1 flex h-[var(--density-row-height)] min-h-11 md:min-h-0 pointer-coarse:min-h-11 items-center gap-2 rounded-control py-2 pl-8 pr-3',
  'cursor-default select-none text-sm text-neutral-12',
  'data-[highlighted]:bg-surface-control',
  'data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50',
]);

export const selectGroupLabelVariants = cva([
  'px-3 py-1.5 font-sans text-xs font-medium text-neutral-10',
]);

type SelectTriggerCvaProps = VariantProps<typeof selectTriggerVariants>;
type SelectSize = NonNullable<SelectTriggerCvaProps['scale']>;

interface SelectProps {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  /**
   * Value to label map: the portalled items unmount when closed, so the trigger reads labels here.
   */
  items?: Record<string, ReactNode>;
  children: ReactNode;
}

interface SelectTriggerProps extends ComponentPropsWithoutRef<'button'> {
  scale?: SelectSize;
  invalid?: boolean;
}

interface SelectValueProps {
  placeholder?: ReactNode;
  className?: string;
}

interface SelectContentProps {
  children: ReactNode;
  className?: string;
}

interface SelectItemProps {
  children: ReactNode;
  value: string;
  disabled?: boolean;
  className?: string;
}

interface SelectGroupProps {
  children: ReactNode;
  className?: string;
}

interface SelectGroupLabelProps {
  children: ReactNode;
  className?: string;
}

function Select({
  value,
  defaultValue,
  onValueChange,
  disabled,
  required,
  name,
  items,
  children,
}: SelectProps) {
  return (
    <BaseSelect.Root
      value={value}
      defaultValue={defaultValue}
      onValueChange={(v) => onValueChange?.((v ?? '') as string)}
      disabled={disabled}
      required={required}
      name={name}
      items={items}
    >
      {children}
    </BaseSelect.Root>
  );
}

function SelectTrigger({
  children,
  scale = 'md',
  invalid,
  className,
  ...props
}: SelectTriggerProps) {
  return (
    <BaseSelect.Trigger
      className={cn(selectTriggerVariants({ scale, invalid }), className)}
      {...props}
    >
      {children}
      <BaseSelect.Icon className="flex shrink-0 items-center">
        <ChevronDown className="h-4 w-4 text-neutral-11" />
      </BaseSelect.Icon>
    </BaseSelect.Trigger>
  );
}

function SelectValue({ placeholder, className }: SelectValueProps) {
  return <BaseSelect.Value placeholder={placeholder} className={cn('truncate', className)} />;
}

function SelectContent({ children, className }: SelectContentProps) {
  return (
    <BaseSelect.Portal container={getPortalContainerRef()}>
      <BaseSelect.Positioner sideOffset={4} className="outline-none" style={{ zIndex: Z_LISTBOX }}>
        <BaseSelect.Popup
          data-select-popup=""
          className={cn(selectContentVariants(), className)}
          style={{ zIndex: Z_LISTBOX }}
        >
          <BaseSelect.List>{children}</BaseSelect.List>
        </BaseSelect.Popup>
      </BaseSelect.Positioner>
    </BaseSelect.Portal>
  );
}

function SelectItem({ children, value, disabled, className }: SelectItemProps) {
  return (
    <BaseSelect.Item
      value={value}
      disabled={disabled}
      className={cn(selectItemVariants(), className)}
    >
      <BaseSelect.ItemIndicator className="absolute left-2 flex items-center">
        <Check className="h-4 w-4" />
      </BaseSelect.ItemIndicator>
      <BaseSelect.ItemText>{children}</BaseSelect.ItemText>
    </BaseSelect.Item>
  );
}

function SelectGroup({ children, className }: SelectGroupProps) {
  return <BaseSelect.Group className={className}>{children}</BaseSelect.Group>;
}

function SelectGroupLabel({ children, className }: SelectGroupLabelProps) {
  return (
    <BaseSelect.GroupLabel className={cn(selectGroupLabelVariants(), className)}>
      {children}
    </BaseSelect.GroupLabel>
  );
}

export {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  SelectGroup,
  SelectGroupLabel,
};

export type {
  SelectProps,
  SelectTriggerProps,
  SelectValueProps,
  SelectContentProps,
  SelectItemProps,
  SelectGroupProps,
  SelectGroupLabelProps,
  SelectSize,
};
