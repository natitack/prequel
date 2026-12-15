/**
 * The anchor counterpart of `Button variant="link"`. A router's `Link` takes `textLinkVariants()`,
 * without the visited colour: every page of an app has been visited.
 */

import type { AnchorHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

/** Turns a link to a page `--link-visited` once the reader has been there. */
export const visitedLinkClass = 'visited:text-link-visited';

// The 44px floor is in `default`, so `inline` can skip it for table cells.
export const textLinkVariants = cva([], {
  variants: {
    density: {
      default: [
        'inline-flex min-h-11 min-w-0 items-center gap-1 rounded-control font-sans text-sm font-medium md:min-h-8 pointer-coarse:min-h-11',
        'text-primary-11 underline underline-offset-4 transition-colors hover:text-primary-12',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
      ],
      inline: cn(
        'underline underline-offset-2',
        'text-neutral-11 hover:text-neutral-12',
        'inline',
        'rounded-control',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8'
      ),
    },
  },
  defaultVariants: { density: 'default' },
});

export type TextLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> &
  VariantProps<typeof textLinkVariants>;

export function TextLink({ className, children, density, ...props }: TextLinkProps) {
  return (
    <a {...props} className={cn(textLinkVariants({ density }), visitedLinkClass, className)}>
      {children}
    </a>
  );
}
