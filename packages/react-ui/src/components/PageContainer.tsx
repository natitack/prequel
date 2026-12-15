/**
 * The horizontal half of page layout: a max-width and a gutter that keeps content off the edge.
 * App bars, banners and the content column share one gutter, so they stay aligned.
 * `as` picks the element, so a `<main>` or a full-bleed `<header>` needs no extra wrapper.
 */

import { type ElementType, type HTMLAttributes, type ReactNode, createElement } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

// The gutter is in the base classes, not per size, so all of a page's surfaces share one inset.
// `full` drops only the max-width: its contents still need the gutter.
export const pageContainerVariants = cva('w-full px-4 font-sans sm:px-6 md:px-8', {
  variants: {
    size: {
      sm: 'max-w-2xl',
      md: 'max-w-4xl',
      lg: 'max-w-6xl',
      full: 'max-w-none',
    },
    centered: {
      true: 'mx-auto',
      false: '',
    },
  },
  defaultVariants: {
    size: 'md',
    centered: true,
  },
});

type PageContainerCvaProps = VariantProps<typeof pageContainerVariants>;

export type ContainerSize = NonNullable<PageContainerCvaProps['size']>;

export type ContainerElement = 'div' | 'main' | 'header' | 'footer' | 'section' | 'nav';

export interface PageContainerProps extends HTMLAttributes<HTMLElement> {
  size?: ContainerSize;
  centered?: boolean;
  as?: ContainerElement;
  children: ReactNode;
}

export function PageContainer({
  size,
  centered,
  as = 'div',
  className,
  children,
  ...props
}: PageContainerProps) {
  return createElement(
    as as ElementType,
    { className: cn(pageContainerVariants({ size, centered }), className), ...props },
    children
  );
}
