/**
 * The vertical half of page layout: rhythm as a named preset, not `py-6 sm:py-8` per surface.
 * A dashboard uses `sm` to fit readings on a screen; a marketing page uses `lg` for one idea.
 */

import { type ElementType, type HTMLAttributes, type ReactNode, createElement } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

export const pageSectionVariants = cva('', {
  variants: {
    size: {
      none: '',
      sm: 'py-4 sm:py-6',
      md: 'py-6 sm:py-8 md:py-12',
      lg: 'py-8 sm:py-12 md:py-16',
    },
  },
  defaultVariants: {
    size: 'md',
  },
});

type PageSectionCvaProps = VariantProps<typeof pageSectionVariants>;

export type SectionSize = NonNullable<PageSectionCvaProps['size']>;

/**
 * `as` makes the rhythm preset and the landmark one element: a `<section>` inside a spacing
 * `<div>` adds an accessibility-tree node that describes nothing.
 */
export type SectionElement = 'section' | 'div' | 'article' | 'main';

export interface PageSectionProps extends HTMLAttributes<HTMLElement> {
  size?: SectionSize;
  as?: SectionElement;
  children: ReactNode;
}

export function PageSection({ size, as = 'div', className, children, ...props }: PageSectionProps) {
  return createElement(
    as as ElementType,
    { className: cn(pageSectionVariants({ size }), className), ...props },
    children
  );
}
