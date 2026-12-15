/**
 * A single-select segmented button group: a pill track with an active segment, rendered through
 * `ToggleGroup`, so one Tab stop and arrow keys between segments. Generic over the value type.
 */
import { type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../lib/cn';
import {
  ToggleGroup,
  toggleGroupVariants,
  toggleGroupItemVariants,
  type ToggleGroupSize,
} from './ToggleGroup';

export const segmentedControlVariants = toggleGroupVariants;

export const segmentedItemVariants = ({
  size,
  active,
}: { size?: SegmentedSize; active?: boolean } = {}) =>
  toggleGroupItemVariants({ size, pressed: active });

export type SegmentedSize = ToggleGroupSize;

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  icon?: LucideIcon;
  /** Accessible name when `label` isn't descriptive text (icon-only, swatch). */
  ariaLabel?: string;
  /**
   * Native, not `Tooltip`: wrapping each segment would change focus order and the DOM shape.
   */
  title?: string;
  /**
   * Caller-supplied, so a replacement keeps its predecessor's selectors. E2E specs address
   * segments by these ids, so renaming one breaks them.
   */
  testId?: string;
}

export interface SegmentedControlProps<T extends string> {
  ariaLabel: string;
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  size?: SegmentedSize;
  /**
   * Stretches the track and gives every segment equal width. The default keeps intrinsic sizing.
   */
  fullWidth?: boolean;
  className?: string;
}

export function SegmentedControl<T extends string>({
  ariaLabel,
  options,
  value,
  onChange,
  disabled = false,
  size = 'md',
  fullWidth = false,
  className,
}: SegmentedControlProps<T>) {
  return (
    <ToggleGroup<T>
      aria-label={ariaLabel}
      value={[value]}
      // A click on the selected segment arrives as an empty value; the control reports it again.
      onValueChange={(next) => onChange(next[0] ?? value)}
      disabled={disabled}
      className={cn(fullWidth && 'flex w-full', className)}
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        return (
          <ToggleGroup.Item
            key={opt.value}
            value={opt.value}
            size={size}
            aria-label={opt.ariaLabel}
            title={opt.title}
            data-testid={opt.testId}
            className={cn(fullWidth && 'flex-1 justify-center')}
          >
            {Icon && <Icon className="h-4 w-4" aria-hidden />}
            {opt.label}
          </ToggleGroup.Item>
        );
      })}
    </ToggleGroup>
  );
}
