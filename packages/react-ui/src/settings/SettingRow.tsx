// One setting: a label, an optional description, and the control.
// Base UI's `Field` names the control, so it needs no `id` or `aria-label`.
// `SegmentedControl` and `ThemeModeControl` are not field controls and name themselves.

import { type ReactNode, useId } from 'react';
import { Field as BaseField } from '@base-ui/react/field';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';
import { FieldDescriptionContext } from '../lib/field-description';

// `inline` wraps below `sm`: a control that does not fit beside the 12rem label drops under it.
export const settingRowVariants = cva('flex gap-x-4 gap-y-2 py-3 font-sans first:pt-0 last:pb-0', {
  variants: {
    layout: {
      inline: 'flex-wrap items-center justify-between sm:flex-nowrap',
      stacked: 'flex-col',
    },
    density: {
      default: '',
      // For a list in a narrow pane: one line a row, at every width.
      compact: 'flex-nowrap py-1',
    },
  },
  defaultVariants: { layout: 'inline', density: 'default' },
});

export const settingRowTextVariants = cva('min-w-0', {
  variants: {
    layout: {
      inline: 'min-w-48 flex-1 sm:min-w-0',
      stacked: '',
    },
    density: {
      default: '',
      compact: 'min-w-0',
    },
  },
  defaultVariants: { layout: 'inline', density: 'default' },
});

export const settingRowLabelVariants = cva('block text-sm font-medium text-neutral-12');

export const settingRowDescriptionVariants = cva('', {
  variants: {
    density: {
      default: 'mt-0.5 text-xs text-neutral-11',
      compact: 'sr-only',
    },
  },
  defaultVariants: { density: 'default' },
});

export const settingRowControlVariants = cva('min-w-0 max-w-full', {
  variants: {
    layout: {
      inline: 'shrink-0',
      stacked: '',
    },
  },
  defaultVariants: { layout: 'inline' },
});

type SettingRowLayout = NonNullable<VariantProps<typeof settingRowVariants>['layout']>;
type SettingRowDensity = NonNullable<VariantProps<typeof settingRowVariants>['density']>;

export interface SettingRowProps {
  label: string;
  /** A glyph drawn before the label, decorative: the label alone names the control. */
  icon?: ReactNode;
  /** A consequence the control cannot show; omit a sentence that restates it. */
  description?: ReactNode;
  /** Ends the description's line, outside it: a quiet control the description does not read out. */
  aside?: ReactNode;
  layout?: SettingRowLayout;
  /** `compact` is one line a row: the description is still the control's, for a screen reader. */
  density?: SettingRowDensity;
  // Pass `false` for `Select` or `Combobox`: a native label click would press their button
  // rather than focus it.
  nativeLabel?: boolean;
  children: ReactNode;
  className?: string;
}

export function SettingRow({
  label,
  icon,
  description,
  aside,
  layout = 'inline',
  density = 'default',
  nativeLabel = true,
  children,
  className,
}: SettingRowProps) {
  const descriptionId = useId();
  return (
    <BaseField.Root className={cn(settingRowVariants({ layout, density }), className)}>
      <div className={cn(settingRowTextVariants({ layout, density }))}>
        <BaseField.Label
          nativeLabel={nativeLabel}
          render={nativeLabel ? undefined : <div />}
          className={cn(settingRowLabelVariants())}
        >
          {icon === undefined ? (
            label
          ) : (
            <span className="inline-flex items-center gap-2">
              <span aria-hidden className="inline-flex shrink-0">
                {icon}
              </span>
              {label}
            </span>
          )}
        </BaseField.Label>
        {aside === undefined ? (
          description !== undefined && (
            <BaseField.Description
              id={descriptionId}
              className={cn(settingRowDescriptionVariants({ density }))}
            >
              {description}
            </BaseField.Description>
          )
        ) : (
          <p className={cn(settingRowDescriptionVariants({ density }))}>
            {description !== undefined && (
              <BaseField.Description id={descriptionId} render={<span />}>
                {description}
              </BaseField.Description>
            )}
            {aside}
          </p>
        )}
      </div>
      <div className={cn(settingRowControlVariants({ layout }))}>
        <FieldDescriptionContext.Provider
          value={description === undefined ? undefined : descriptionId}
        >
          {children}
        </FieldDescriptionContext.Provider>
      </div>
    </BaseField.Root>
  );
}

export type { SettingRowLayout, SettingRowDensity };
