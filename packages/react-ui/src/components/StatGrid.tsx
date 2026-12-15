/**
 * A row of KPI tiles: two across below `md`, then four. A fifth tile wraps to a second row
 * rather than shrinking a figure below legibility.
 */

import { type ElementType, type HTMLAttributes, type ReactNode, createElement } from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '../lib/cn';

// Variant-less on purpose: a `columns` option would reintroduce the per-screen divergence.
// `tabular-nums` sits on the grid so every figure in a tile aligns.
export const statGridVariants = cva('grid grid-cols-2 gap-3 tabular-nums sm:gap-4 md:grid-cols-4');

export type StatGridElement = 'div' | 'dl';

export interface StatGridProps extends HTMLAttributes<HTMLElement> {
  as?: StatGridElement;
  children: ReactNode;
}

export function StatGrid({ as = 'div', className, children, ...props }: StatGridProps) {
  return createElement(
    as as ElementType,
    { className: cn(statGridVariants(), className), ...props },
    children
  );
}
