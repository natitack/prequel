/**
 * Horizontal overflow with an affordance. A bare `overflow-x-auto` shows no scrollbar on touch,
 * so a rail looks like it has fewer items. This adds a fade shown only where more content lies,
 * scroll-snap so items land aligned, and arrow-key scrolling for pointer-free use.
 */

import {
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cva } from 'class-variance-authority';
import { IconButton } from './IconButton';
import { cn } from '../lib/cn';

export const scrollRailVariants = cva('relative min-w-0');

export const scrollRailScrollerVariants = cva(
  [
    'flex min-w-0 overflow-x-auto overscroll-x-contain scroll-smooth scrollbar-none',
    // Matches the controls inside the rail, so the focus ring's corner lines up with theirs.
    'rounded-control',
    // The scroller is tabbable for arrow-key scrolling, so it shows focus.
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
  ],
  {
    variants: {
      snap: {
        start: 'snap-x snap-mandatory [&>*]:snap-start',
        center: 'snap-x snap-mandatory [&>*]:snap-center',
        none: '',
      },
      gap: {
        sm: 'gap-2',
        md: 'gap-3 sm:gap-4',
      },
    },
    defaultVariants: {
      snap: 'start',
      gap: 'md',
    },
  }
);

export const scrollRailFadeVariants = cva(
  [
    // A gradient, not an elevation, so nothing here casts a shadow.
    // Motion comes from the transition defaults, so no `duration-*` class is set here.
    'pointer-events-none absolute inset-y-0 w-8 opacity-0 transition-opacity',
    'data-[visible]:opacity-100',
  ],
  {
    variants: {
      side: {
        start: 'left-0 bg-linear-to-r',
        end: 'right-0 bg-linear-to-l',
      },
      // The fade must match the surface it sits on, or it shows as a pale band.
      surface: {
        page: 'from-surface-page to-transparent',
        chrome: 'from-surface-chrome to-transparent',
        control: 'from-surface-control to-transparent',
      },
    },
    defaultVariants: {
      side: 'start',
      surface: 'page',
    },
  }
);

// A wheel moves a rail only sideways with a modifier, so a mouse gets buttons. Touch has its swipe.
export const scrollRailControlVariants = cva(
  'absolute top-1/2 hidden -translate-y-1/2 bg-surface-page shadow-surface [@media(hover:hover)]:inline-flex',
  {
    variants: {
      side: {
        start: 'start-1',
        end: 'end-1',
      },
    },
    defaultVariants: { side: 'start' },
  }
);

export type ScrollRailSnap = 'start' | 'center' | 'none';
export type ScrollRailGap = 'sm' | 'md';
export type ScrollRailSurface = 'page' | 'chrome' | 'control';

export interface ScrollRailProps extends Omit<HTMLAttributes<HTMLDivElement>, 'onScroll'> {
  children: ReactNode;
  /**
   * The scroller's accessible name, required: a focusable region without one fails WCAG 4.1.2.
   */
  label: string;
  snap?: ScrollRailSnap;
  gap?: ScrollRailGap;
  surface?: ScrollRailSurface;
  scrollerClassName?: string;
  /** Previous and next buttons, for a pointer that hovers, where more content lies. */
  controls?: boolean;
}

/** Sub-pixel slop: `scrollWidth` is fractional, `clientWidth` is rounded. */
const EDGE_EPSILON = 1;

/** How far an arrow key travels: most of a screen, keeping context on screen. */
const ARROW_STEP_RATIO = 0.8;

export function ScrollRail({
  children,
  label,
  snap,
  gap,
  surface = 'page',
  className,
  scrollerClassName,
  controls = false,
  ...props
}: ScrollRailProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  // Both false at first: happy-dom reports zero metrics, and a stray fade is worse than none.
  const [edges, setEdges] = useState({ start: false, end: false });

  const measure = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const { scrollLeft, clientWidth, scrollWidth } = el;
    setEdges({
      start: scrollLeft > EDGE_EPSILON,
      end: scrollLeft + clientWidth < scrollWidth - EDGE_EPSILON,
    });
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    measure();
    // Children can resize without scrolling, so `onScroll` alone would leave the fades stale.
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  const handleKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    // Only when the rail itself has focus: arrow keys in a focused child must not scroll it.
    if (event.target !== event.currentTarget) return;
    const el = scrollerRef.current;
    if (!el) return;

    const step = el.clientWidth * ARROW_STEP_RATIO;
    switch (event.key) {
      case 'ArrowRight':
        el.scrollBy({ left: step });
        break;
      case 'ArrowLeft':
        el.scrollBy({ left: -step });
        break;
      case 'Home':
        el.scrollTo({ left: 0 });
        break;
      case 'End':
        el.scrollTo({ left: el.scrollWidth });
        break;
      default:
        return;
    }
    // Only for the keys actually handled, so Tab and typing are untouched.
    event.preventDefault();
  }, []);

  const page = (direction: 1 | -1) =>
    scrollerRef.current?.scrollBy({
      left: direction * scrollerRef.current.clientWidth * ARROW_STEP_RATIO,
    });

  return (
    <div className={cn(scrollRailVariants(), className)} {...props}>
      <div
        ref={scrollerRef}
        role="group"
        aria-label={label}
        tabIndex={0}
        onScroll={measure}
        onKeyDown={handleKeyDown}
        className={cn(scrollRailScrollerVariants({ snap, gap }), scrollerClassName)}
      >
        {children}
      </div>
      <div
        aria-hidden
        data-visible={edges.start ? '' : undefined}
        className={cn(scrollRailFadeVariants({ side: 'start', surface }))}
      />
      <div
        aria-hidden
        data-visible={edges.end ? '' : undefined}
        className={cn(scrollRailFadeVariants({ side: 'end', surface }))}
      />
      {controls && edges.start && (
        <IconButton
          variant="outline"
          color="neutral"
          size="sm"
          icon={ChevronLeft}
          label={`Earlier in ${label}`}
          onClick={() => page(-1)}
          className={scrollRailControlVariants({ side: 'start' })}
        />
      )}
      {controls && edges.end && (
        <IconButton
          variant="outline"
          color="neutral"
          size="sm"
          icon={ChevronRight}
          label={`Later in ${label}`}
          onClick={() => page(1)}
          className={scrollRailControlVariants({ side: 'end' })}
        />
      )}
    </div>
  );
}
