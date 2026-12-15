/**
 * Tests for ScrollRail.
 *
 * happy-dom reports 0 for every layout metric and ships no scrollBy/scrollTo,
 * so both are faked per test. That is also why the component's initial edge
 * state is `false`/`false`: a fade that should not be there is worse than a
 * missing one.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  ScrollRail,
  scrollRailFadeVariants,
  scrollRailScrollerVariants,
  type ScrollRailSurface,
} from '../src/components/ScrollRail';

/** Give the scroller real metrics and spy on its scrolling methods. */
function fakeMetrics(
  el: HTMLElement,
  { scrollLeft = 0, clientWidth = 200, scrollWidth = 200 } = {}
) {
  Object.defineProperty(el, 'clientWidth', { value: clientWidth, configurable: true });
  Object.defineProperty(el, 'scrollWidth', { value: scrollWidth, configurable: true });
  Object.defineProperty(el, 'scrollLeft', {
    value: scrollLeft,
    writable: true,
    configurable: true,
  });
  const scrollBy = vi.fn();
  const scrollTo = vi.fn();
  Object.defineProperty(el, 'scrollBy', { value: scrollBy, configurable: true });
  Object.defineProperty(el, 'scrollTo', { value: scrollTo, configurable: true });
  return { scrollBy, scrollTo };
}

const rail = () => screen.getByRole('group', { name: 'Metrics' });
const fades = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('[aria-hidden="true"]')) as HTMLElement[];

describe('ScrollRail', () => {
  describe('structure and a11y', () => {
    it('names the scrollable region — it is focusable, so it must have a name', () => {
      render(<ScrollRail label="Metrics">x</ScrollRail>);
      expect(rail()).toBeInTheDocument();
    });

    it('makes the scroller keyboard-reachable', () => {
      render(<ScrollRail label="Metrics">x</ScrollRail>);
      expect(rail()).toHaveAttribute('tabindex', '0');
    });

    it('renders its children', () => {
      render(
        <ScrollRail label="Metrics">
          <button type="button">Pace</button>
          <button type="button">Steps</button>
        </ScrollRail>
      );
      expect(screen.getByRole('button', { name: 'Pace' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Steps' })).toBeInTheDocument();
    });

    it('hides both fades from assistive tech', () => {
      const { container } = render(<ScrollRail label="Metrics">x</ScrollRail>);
      expect(fades(container)).toHaveLength(2);
    });

    it('carries the one focus ring', () => {
      render(<ScrollRail label="Metrics">x</ScrollRail>);
      expect(rail()).toHaveClass('focus-visible:ring-primary-8');
    });
  });

  describe('edge fades', () => {
    it('paints neither fade when there is nothing to scroll', () => {
      const { container } = render(<ScrollRail label="Metrics">x</ScrollRail>);
      fakeMetrics(rail(), { clientWidth: 200, scrollWidth: 200 });
      fireEvent.scroll(rail());
      for (const fade of fades(container)) expect(fade).not.toHaveAttribute('data-visible');
    });

    it('paints the end fade when there is more to the right', () => {
      const { container } = render(<ScrollRail label="Metrics">x</ScrollRail>);
      fakeMetrics(rail(), { scrollLeft: 0, clientWidth: 200, scrollWidth: 500 });
      fireEvent.scroll(rail());
      const [start, end] = fades(container);
      expect(start).not.toHaveAttribute('data-visible');
      expect(end).toHaveAttribute('data-visible');
    });

    it('paints the start fade once scrolled away from the left edge', () => {
      const { container } = render(<ScrollRail label="Metrics">x</ScrollRail>);
      fakeMetrics(rail(), { scrollLeft: 300, clientWidth: 200, scrollWidth: 500 });
      fireEvent.scroll(rail());
      const [start, end] = fades(container);
      expect(start).toHaveAttribute('data-visible');
      // 300 + 200 === 500, so there is nothing further right.
      expect(end).not.toHaveAttribute('data-visible');
    });

    it('paints both when scrolled to the middle', () => {
      const { container } = render(<ScrollRail label="Metrics">x</ScrollRail>);
      fakeMetrics(rail(), { scrollLeft: 100, clientWidth: 200, scrollWidth: 500 });
      fireEvent.scroll(rail());
      for (const fade of fades(container)) expect(fade).toHaveAttribute('data-visible');
    });
  });

  describe('keyboard scrolling', () => {
    it('ArrowRight scrolls forward by most of a screen', () => {
      render(<ScrollRail label="Metrics">x</ScrollRail>);
      const { scrollBy } = fakeMetrics(rail(), { clientWidth: 200, scrollWidth: 500 });
      fireEvent.keyDown(rail(), { key: 'ArrowRight' });
      expect(scrollBy).toHaveBeenCalledWith({ left: 160 });
    });

    it('ArrowLeft scrolls back', () => {
      render(<ScrollRail label="Metrics">x</ScrollRail>);
      const { scrollBy } = fakeMetrics(rail(), { clientWidth: 200, scrollWidth: 500 });
      fireEvent.keyDown(rail(), { key: 'ArrowLeft' });
      expect(scrollBy).toHaveBeenCalledWith({ left: -160 });
    });

    it('Home and End jump to the ends', () => {
      render(<ScrollRail label="Metrics">x</ScrollRail>);
      const { scrollTo } = fakeMetrics(rail(), { clientWidth: 200, scrollWidth: 500 });
      fireEvent.keyDown(rail(), { key: 'Home' });
      expect(scrollTo).toHaveBeenCalledWith({ left: 0 });
      fireEvent.keyDown(rail(), { key: 'End' });
      expect(scrollTo).toHaveBeenCalledWith({ left: 500 });
    });

    it('ignores keys it does not handle', () => {
      render(<ScrollRail label="Metrics">x</ScrollRail>);
      const { scrollBy, scrollTo } = fakeMetrics(rail());
      fireEvent.keyDown(rail(), { key: 'a' });
      expect(scrollBy).not.toHaveBeenCalled();
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('does not hijack arrow keys pressed inside a focused child control', () => {
      render(
        <ScrollRail label="Metrics">
          <button type="button">Pace</button>
        </ScrollRail>
      );
      const { scrollBy } = fakeMetrics(rail(), { clientWidth: 200, scrollWidth: 500 });
      fireEvent.keyDown(screen.getByRole('button', { name: 'Pace' }), { key: 'ArrowRight' });
      expect(scrollBy).not.toHaveBeenCalled();
    });
  });

  describe('variants', () => {
    it('snaps children to the start by default', () => {
      render(<ScrollRail label="Metrics">x</ScrollRail>);
      const el = rail();
      expect(el).toHaveClass('snap-x');
      expect(el).toHaveClass('[&>*]:snap-start');
    });

    it('snap="center" centres them', () => {
      render(
        <ScrollRail label="Metrics" snap="center">
          x
        </ScrollRail>
      );
      expect(rail()).toHaveClass('[&>*]:snap-center');
    });

    it('snap="none" turns snapping off', () => {
      render(
        <ScrollRail label="Metrics" snap="none">
          x
        </ScrollRail>
      );
      expect(rail()).not.toHaveClass('snap-x');
    });

    it.each(['sm', 'md'] as const)('gap=%s applies its spacing', (gap) => {
      render(
        <ScrollRail label="Metrics" gap={gap}>
          x
        </ScrollRail>
      );
      expect(rail()).toHaveClass(gap === 'sm' ? 'gap-2' : 'gap-3');
    });

    it.each(['page', 'chrome', 'control'] as ScrollRailSurface[])(
      'surface=%s blends the fade into that surface role',
      (surface) => {
        const { container } = render(
          <ScrollRail label="Metrics" surface={surface}>
            x
          </ScrollRail>
        );
        for (const fade of fades(container)) {
          expect(fade).toHaveClass(`from-surface-${surface}`);
        }
      }
    );

    it('hides the native scrollbar, having replaced it with a fade', () => {
      render(<ScrollRail label="Metrics">x</ScrollRail>);
      expect(rail()).toHaveClass('scrollbar-none');
      expect(rail()).toHaveClass('overflow-x-auto');
    });
  });

  it('applies className to the wrapper and scrollerClassName to the scroller', () => {
    const { container } = render(
      <ScrollRail label="Metrics" className="mb-4" scrollerClassName="py-1">
        x
      </ScrollRail>
    );
    expect(container.firstElementChild).toHaveClass('mb-4');
    expect(rail()).toHaveClass('py-1');
  });

  it('disconnects its ResizeObserver on unmount', () => {
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = disconnect;
      }
    );
    const { unmount } = render(<ScrollRail label="Metrics">x</ScrollRail>);
    unmount();
    expect(disconnect).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('renders without a ResizeObserver at all', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    expect(() => render(<ScrollRail label="Metrics">x</ScrollRail>)).not.toThrow();
    vi.unstubAllGlobals();
  });

  it('exports callable CVAs', () => {
    expect(scrollRailScrollerVariants({ snap: 'none' })).toContain('overflow-x-auto');
    expect(scrollRailFadeVariants({ side: 'end' })).toContain('right-0');
  });
});
