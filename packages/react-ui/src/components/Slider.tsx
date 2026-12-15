/**
 * Range slider on Base UI: keyboard interaction, custom track styling, and form integration.
 */

import type { CSSProperties, ReactNode } from 'react';
import { Slider as BaseSlider } from '@base-ui/react/slider';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

// `min-h-11` is a 44px touch target (WCAG 2.5.5); a mouse from `md` gets the 24px row.
export const sliderVariants = cva('relative flex items-center font-sans', {
  variants: {
    size: {
      sm: 'min-h-11 md:min-h-5 pointer-coarse:min-h-11',
      md: 'min-h-11 md:min-h-6 pointer-coarse:min-h-11',
      lg: 'min-h-12 md:min-h-7 pointer-coarse:min-h-12',
    },
  },
  defaultVariants: {
    size: 'md',
  },
});

// Track and thumb are separate variants, so overriding one axis never clashes in tailwind-merge.
export const sliderTrackVariants = cva(
  ['relative w-full rounded-full bg-neutral-6 overflow-hidden'].join(' '),
  {
    variants: {
      size: {
        sm: 'h-1.5',
        md: 'h-2',
        lg: 'h-2.5',
      },
    },
    defaultVariants: {
      size: 'md',
    },
  }
);

export const sliderIndicatorVariants = cva('absolute h-full bg-primary-9 rounded-full');

// The thumb sits on the track and does not float, so it carries no shadow and no hover growth.
export const sliderThumbVariants = cva(
  [
    'block rounded-full',
    'bg-white border-2 border-primary-9',
    'transition-colors',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
    'data-[disabled]:opacity-50',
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

type SliderCvaVariantProps = VariantProps<typeof sliderVariants>;
type SliderSize = NonNullable<SliderCvaVariantProps['size']>;
type SliderValue = number | number[];
type SliderMark = number | { value: number; label?: ReactNode };

interface SliderProps {
  value?: SliderValue;
  defaultValue?: SliderValue;
  onValueChange?: (value: SliderValue) => void;
  onValueCommitted?: (value: SliderValue) => void;
  marks?: SliderMark[];
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  size?: SliderSize;
  trackStyle?: CSSProperties;
  className?: string;
  'aria-label'?: string;
  name?: string;
}

export function Slider({
  value,
  defaultValue,
  onValueChange,
  onValueCommitted,
  marks,
  min = 0,
  max = 100,
  step = 1,
  disabled = false,
  size = 'md',
  trackStyle,
  className = '',
  'aria-label': ariaLabel,
  name,
}: SliderProps) {
  // One thumb per value: a bare number yields one thumb, and an array a range.
  const resolved = value ?? defaultValue;
  const thumbCount = Array.isArray(resolved) ? Math.max(resolved.length, 1) : 1;
  // Thumb keys are built outside the render map, so no key is the map index.
  const thumbKeys = Array.from({ length: thumbCount }, (_, i) => `thumb-${i}`);
  const span = max > min ? max - min : 1;

  return (
    <BaseSlider.Root
      value={value}
      defaultValue={defaultValue}
      onValueChange={(val) => onValueChange?.(val as SliderValue)}
      onValueCommitted={(val) => onValueCommitted?.(val as SliderValue)}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      name={name}
      className={cn(sliderVariants({ size }), className)}
    >
      <BaseSlider.Control className="relative flex items-center w-full h-5 cursor-pointer data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed">
        <BaseSlider.Track className={cn(sliderTrackVariants({ size }))} style={trackStyle}>
          {!trackStyle && <BaseSlider.Indicator className={cn(sliderIndicatorVariants())} />}
        </BaseSlider.Track>
        {thumbKeys.map((thumbKey) => (
          <BaseSlider.Thumb
            key={thumbKey}
            aria-label={ariaLabel}
            className={cn(sliderThumbVariants({ size }))}
          />
        ))}
        {marks?.map((mark) => {
          const markValue = typeof mark === 'number' ? mark : mark.value;
          const markLabel = typeof mark === 'number' ? undefined : mark.label;
          const pct = ((markValue - min) / span) * 100;
          return (
            <span
              key={`mark-${markValue}`}
              data-slider-mark=""
              className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-center"
              style={{ left: `${pct}%` }}
            >
              <span className="mx-auto block h-1.5 w-1.5 rounded-full bg-neutral-8" />
              {markLabel !== undefined && markLabel !== null && (
                <span className="mt-1 block text-xs text-neutral-10">{markLabel}</span>
              )}
            </span>
          );
        })}
      </BaseSlider.Control>
    </BaseSlider.Root>
  );
}

export type { SliderProps, SliderSize, SliderValue, SliderMark };
