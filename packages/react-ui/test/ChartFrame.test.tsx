/**
 * Tests for ChartFrame.
 *
 * Two environment facts drive the setup here: the global `ResizeObserver` mock
 * never invokes its callback (so width stays at FALLBACK_WIDTH unless a test
 * installs a firing one), and the global `matchMedia` mock always reports
 * `false` (so `ratio="auto"` resolves to `tall` unless a test stubs it).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import {
  ChartFrame,
  chartFrameVariants,
  type ChartFrameMetrics,
} from '../src/components/ChartFrame';
import { installMatchMedia } from '../src/test-setup';
import { itForwardsHostProps } from './conformance';

/** A ResizeObserver whose callback a test can fire with a chosen width. */
function installResizeObserver() {
  let callback: ((entries: { contentRect: { width: number } }[]) => void) | null = null;
  const disconnect = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: (entries: { contentRect: { width: number } }[]) => void) {
        callback = cb;
      }
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = disconnect;
    }
  );
  return {
    disconnect,
    resizeTo(width: number) {
      act(() => callback?.([{ contentRect: { width } }]));
    },
  };
}

/** Renders the metrics object so assertions can read it back. */
function Capture(metrics: ChartFrameMetrics) {
  return <span data-testid="m">{JSON.stringify(metrics)}</span>;
}
const readMetrics = (): ChartFrameMetrics =>
  JSON.parse(screen.getByTestId('m').textContent ?? '{}') as ChartFrameMetrics;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ChartFrame', () => {
  it('calls children with metrics rather than rendering a node', () => {
    render(<ChartFrame>{Capture}</ChartFrame>);
    const m = readMetrics();
    expect(m).toHaveProperty('width');
    expect(m).toHaveProperty('height');
    expect(m).toHaveProperty('ticks');
    expect(m).toHaveProperty('maxBars');
  });

  it('assumes a fallback width before the first measurement', () => {
    // Not 0: a chart rendered at zero width on first paint flashes empty.
    render(<ChartFrame>{Capture}</ChartFrame>);
    expect(readMetrics().width).toBe(640);
  });

  describe('height follows width', () => {
    it('derives height from the tall ratio below md', () => {
      const ro = installResizeObserver();
      render(
        <ChartFrame minHeight={0} maxHeight={9999}>
          {Capture}
        </ChartFrame>
      );
      ro.resizeTo(400);
      // 400 / (4/3) = 300
      expect(readMetrics().height).toBe(300);
    });

    it('derives height from the wide ratio at md', () => {
      installMatchMedia(true);
      const ro = installResizeObserver();
      render(
        <ChartFrame minHeight={0} maxHeight={9999}>
          {Capture}
        </ChartFrame>
      );
      ro.resizeTo(1600);
      // 1600 / (16/9) = 900
      expect(readMetrics().height).toBe(900);
    });

    it('clamps to minHeight on a very narrow frame', () => {
      const ro = installResizeObserver();
      render(<ChartFrame minHeight={200}>{Capture}</ChartFrame>);
      ro.resizeTo(120);
      expect(readMetrics().height).toBe(200);
    });

    it('clamps to maxHeight on a very wide frame', () => {
      const ro = installResizeObserver();
      render(<ChartFrame maxHeight={420}>{Capture}</ChartFrame>);
      ro.resizeTo(4000);
      expect(readMetrics().height).toBe(420);
    });

    it('ignores a zero measurement rather than collapsing to minHeight', () => {
      const ro = installResizeObserver();
      render(<ChartFrame>{Capture}</ChartFrame>);
      ro.resizeTo(0);
      expect(readMetrics().width).toBe(640);
    });
  });

  describe('ratio', () => {
    it('auto resolves to tall below md', () => {
      const ro = installResizeObserver();
      render(
        <ChartFrame ratio="auto" minHeight={0} maxHeight={9999}>
          {Capture}
        </ChartFrame>
      );
      ro.resizeTo(480);
      expect(readMetrics().height).toBe(360); // 4:3
    });

    it('auto resolves to wide at md', () => {
      installMatchMedia(true);
      const ro = installResizeObserver();
      render(
        <ChartFrame ratio="auto" minHeight={0} maxHeight={9999}>
          {Capture}
        </ChartFrame>
      );
      ro.resizeTo(480);
      expect(readMetrics().height).toBe(270); // 16:9
    });

    it('an explicit ratio overrides the breakpoint', () => {
      installMatchMedia(true);
      const ro = installResizeObserver();
      render(
        <ChartFrame ratio="tall" minHeight={0} maxHeight={9999}>
          {Capture}
        </ChartFrame>
      );
      ro.resizeTo(480);
      expect(readMetrics().height).toBe(360);
    });
  });

  describe('ticks', () => {
    it('budgets 4 below md', () => {
      render(<ChartFrame>{Capture}</ChartFrame>);
      expect(readMetrics().ticks).toBe(4);
    });

    it('budgets 8 at md', () => {
      installMatchMedia(true);
      render(<ChartFrame>{Capture}</ChartFrame>);
      expect(readMetrics().ticks).toBe(8);
    });
  });

  describe('maxBars', () => {
    it('is the number of bars that fit at the minimum legible width', () => {
      const ro = installResizeObserver();
      render(<ChartFrame minBarWidth={10}>{Capture}</ChartFrame>);
      ro.resizeTo(400);
      expect(readMetrics().maxBars).toBe(40);
    });

    it('never falls below four, however narrow the frame', () => {
      const ro = installResizeObserver();
      render(<ChartFrame minBarWidth={100}>{Capture}</ChartFrame>);
      ro.resizeTo(120);
      expect(readMetrics().maxBars).toBe(4);
    });
  });

  describe('chrome', () => {
    it('is bare by default — the caller usually already has a card', () => {
      const { container } = render(<ChartFrame>{Capture}</ChartFrame>);
      expect(container.firstElementChild).not.toHaveClass('border');
    });

    it('variant="framed" draws the chart-figure surface', () => {
      const { container } = render(<ChartFrame variant="framed">{Capture}</ChartFrame>);
      const el = container.firstElementChild as HTMLElement;
      expect(el).toHaveClass('rounded-surface');
      expect(el).toHaveClass('border-border-structural');
      expect(el).toHaveClass('bg-surface-page');
      // Rule 3: a chart in document flow does not float, so it casts no shadow.
      expect(el.className).not.toContain('shadow');
    });
  });

  it('disconnects its ResizeObserver on unmount', () => {
    const ro = installResizeObserver();
    const { unmount } = render(<ChartFrame>{Capture}</ChartFrame>);
    unmount();
    expect(ro.disconnect).toHaveBeenCalled();
  });

  it('renders without a ResizeObserver at all', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    expect(() => render(<ChartFrame>{Capture}</ChartFrame>)).not.toThrow();
  });

  itForwardsHostProps({
    render: (props) => <ChartFrame {...props}>{Capture}</ChartFrame>,
  });

  it('exports a callable CVA', () => {
    expect(chartFrameVariants({ variant: 'framed' })).toContain('rounded-surface');
    expect(chartFrameVariants({ variant: 'bare' })).toContain('w-full');
  });
});
