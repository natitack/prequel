/**
 * The header row of a pane or page, with one min-height, safe-area rule and title shape.
 * `Drawer` composes `paneHeaderVariants` around Base UI's `Title` node, which names the dialog.
 * `topInset: 'safe'` grows the row by the top safe-area inset; `'none'` for an inset already paid.
 */
import type { ReactNode } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Skeleton } from './Skeleton';
import { cn } from '../lib/cn';

export type PaneSide = 'start' | 'end';

export const paneHeaderVariants = cva(
  'flex shrink-0 items-center gap-1 bg-surface-page ps-[max(1rem,env(safe-area-inset-left))]',
  {
    variants: {
      topInset: {
        safe: 'min-h-[calc(3.5rem+env(safe-area-inset-top))] pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2',
        none: 'min-h-14 py-2',
      },
      // A trailing control's own padding fills its 44px square; the row gives it half the gutter.
      end: {
        control: 'pe-[max(0.5rem,env(safe-area-inset-right))]',
        gutter: 'pe-[max(1rem,env(safe-area-inset-right))]',
      },
      divider: {
        true: 'border-b border-border-structural',
        false: '',
      },
      hideTitle: {
        true: 'justify-end',
        false: '',
      },
    },
    defaultVariants: {
      topInset: 'safe',
      end: 'control',
      divider: true,
      hideTitle: false,
    },
  }
);

// `[overflow-wrap:anywhere]` because a pane's name is user- or model-authored: a long word
// with nowhere to break would push the trailing control off the screen.
export const paneHeaderTitleVariants = cva(
  'min-w-0 flex-1 text-base font-semibold leading-snug text-neutral-12 [overflow-wrap:anywhere]',
  {
    variants: {
      lines: {
        1: 'truncate',
        2: 'line-clamp-2',
      },
    },
    defaultVariants: {
      lines: 2,
    },
  }
);

export const paneHeaderStackVariants = cva('flex min-w-0 flex-1 flex-col');

type PaneHeaderCvaProps = VariantProps<typeof paneHeaderVariants>;

export type PaneHeaderTopInset = NonNullable<PaneHeaderCvaProps['topInset']>;
export type PaneHeaderEnd = NonNullable<PaneHeaderCvaProps['end']>;

export interface PaneHeaderProps {
  title: ReactNode;
  level?: 1 | 2;
  /** Keeps `title` in the accessible tree and hides it visually. */
  hideTitle?: boolean;
  loading?: boolean;
  /** `1` truncates, `2` clamps: a long name wraps rather than pushing a control off screen. */
  titleLines?: 1 | 2;
  /** A line under the title and outside the heading, such as where the pane belongs. */
  subtitle?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  topInset?: PaneHeaderTopInset;
  /** The trailing gutter. Defaults to `control` with `trailing`, `gutter` without. */
  end?: PaneHeaderEnd;
  divider?: boolean;
  id?: string;
  className?: string;
  /**
   * Extra classes for the heading, such as a centred title. The `loading` skeleton takes none.
   */
  titleClassName?: string;
}

export function PaneHeader({
  title,
  level = 2,
  hideTitle = false,
  loading = false,
  titleLines = 2,
  subtitle,
  leading,
  trailing,
  topInset = 'safe',
  end,
  divider = true,
  id,
  className,
  titleClassName,
}: PaneHeaderProps) {
  const Heading = level === 1 ? 'h1' : 'h2';
  const stacked = !loading && Boolean(subtitle);
  const named = loading ? (
    // No heading at all while it loads: an empty one is announced as a
    // level with no name, and the name arrives a moment later anyway.
    <Skeleton className="h-5 w-full max-w-48" />
  ) : (
    <Heading
      className={cn(
        paneHeaderTitleVariants({ lines: titleLines }),
        stacked && 'flex-none',
        hideTitle && 'sr-only',
        titleClassName
      )}
    >
      {title}
    </Heading>
  );
  return (
    <header
      id={id}
      className={cn(
        paneHeaderVariants({
          topInset,
          end: end ?? (trailing === undefined ? 'gutter' : 'control'),
          divider,
          hideTitle,
        }),
        className
      )}
    >
      {leading}
      {stacked ? (
        <div className={paneHeaderStackVariants()}>
          {named}
          {subtitle}
        </div>
      ) : (
        named
      )}
      {trailing}
    </header>
  );
}
