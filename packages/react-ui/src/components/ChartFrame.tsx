/**
 * Sizes the chart from its width, and reports the bars that width fits.
 */

import { type HTMLAttributes, type ReactNode, useEffect, useRef, useState } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { useBreakpoint } from '../hooks/useBreakpoint';
import { cn } from '../lib/cn';

export const chartFrameVariants = cva('w-full min-w-0', {
  variants: {
    variant: {
      bare: '',
      framed: 'rounded-surface border border-border-structural bg-surface-page p-3 sm:p-4',
    },
  },
  defaultVariants: {
    variant: 'bare',
  },
});

type ChartFrameCvaProps = VariantProps<typeof chartFrameVariants>;

export type ChartFrameVariant = NonNullable<ChartFrameCvaProps['variant']>;

export type ChartFrameRatio = 'tall' | 'wide' | 'auto';

/** What the frame worked out for the width it actually got. */
export interface ChartFrameMetrics {
  width: number;
  height: number;
  /** x-axis tick budget: 4 below `md`, 8 at or above. Nothing reads it yet. */
  ticks: number;
  maxBars: number;
}

export interface ChartFrameProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  children: (metrics: ChartFrameMetrics) => ReactNode;
  ratio?: ChartFrameRatio;
  variant?: ChartFrameVariant;
  minHeight?: number;
  maxHeight?: number;
  /** Narrowest a bar may be before `maxBars` starts dropping rows. Default 14. */
  minBarWidth?: number;
}

const RATIOS = { tall: 4 / 3, wide: 16 / 9 } as const;

/** Width assumed before the first measurement; 0 would flash an empty chart. */
const FALLBACK_WIDTH = 640;

export function ChartFrame({
  children,
  ratio = 'auto',
  variant,
  minHeight = 200,
  maxHeight = 420,
  minBarWidth = 14,
  className,
  ...props
}: ChartFrameProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(FALLBACK_WIDTH);
  const isWide = useBreakpoint('md');

  useEffect(() => {
    const el = frameRef.current;
    if (!el || typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver((entries) => {
      const measured = entries[0]?.contentRect.width ?? 0;
      // Ignore a zero width: a hidden frame would shrink the chart to `minHeight` and keep it.
      if (measured > 0) setWidth(measured);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const resolved = ratio === 'auto' ? (isWide ? 'wide' : 'tall') : ratio;
  const height = Math.min(maxHeight, Math.max(minHeight, Math.round(width / RATIOS[resolved])));
  const metrics: ChartFrameMetrics = {
    width,
    height,
    ticks: isWide ? 8 : 4,
    maxBars: Math.max(4, Math.floor(width / minBarWidth)),
  };

  return (
    <div ref={frameRef} className={cn(chartFrameVariants({ variant }), className)} {...props}>
      {children(metrics)}
    </div>
  );
}
