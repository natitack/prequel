// A native range input, not Base UI's `Slider`, whose hidden thumb input covers the track.
// Native range inputs are keyboard, click and drag accessible without extra work.
import type { CSSProperties } from 'react';
import { cn } from '../lib/cn';

export interface ThemeSliderProps {
  id: string;
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (value: number) => void;
  unit?: string;
  valueLabel?: string;
  ariaValueText?: string;
  /** Inline style for the track — the colour ramps are computed gradients. */
  trackStyle?: CSSProperties;
  trackClassName?: string;
  name?: string;
  'data-testid'?: string;
  valueTestId?: string;
}

export function ThemeSlider({
  id,
  label,
  min,
  max,
  step = 1,
  value,
  onChange,
  unit = '',
  valueLabel,
  ariaValueText,
  trackStyle,
  trackClassName,
  name,
  'data-testid': testId,
  valueTestId,
}: ThemeSliderProps) {
  const readout = valueLabel ?? `${value}${unit}`;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="text-sm font-medium text-neutral-11">
          {label}
        </label>
        <span data-testid={valueTestId} className="text-xs text-neutral-10 tabular-nums">
          {readout}
        </span>
      </div>
      <input
        id={id}
        data-testid={testId}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        name={name}
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuetext={ariaValueText ?? readout}
        // A 44px touch target on a thin rail: `h-11 py-4` grows the box and `bg-clip-content` clips
        // the paint to the 12px middle. A mouse from `md` gets the bare rail.
        className={cn(
          'w-full h-11 py-4 bg-clip-content md:h-3 md:py-0 pointer-coarse:h-11 pointer-coarse:py-4',
          'rounded-full appearance-none cursor-pointer accent-primary-9',
          trackClassName ?? (trackStyle ? undefined : 'bg-neutral-6')
        )}
        style={trackStyle}
      />
    </div>
  );
}
