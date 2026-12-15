/**
 * The held stepper bound to a real button. The ramp's numbers are pinned without a DOM;
 * this file pins the trap, which fails both ways: Enter steps zero, or a mouse steps twice.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { useHoldRepeat } from '../src/hooks/useHoldRepeat';
import { REPEAT_FLOOR_MS, REPEAT_START_MS, nextRepeatDelay } from '../src/lib/press';

function Stepper({ step, disabled }: { step: () => void; disabled?: boolean }) {
  const handlers = useHoldRepeat(step, disabled);
  return (
    <button type="button" {...handlers}>
      plus
    </button>
  );
}

const target = () => screen.getByRole('button', { name: 'plus' });

/** A pointer press that is released at once — the browser's tap, click included. */
function mouseTap(el: HTMLElement) {
  fireEvent.pointerDown(el);
  fireEvent.pointerUp(el);
  fireEvent.click(el);
}

beforeEach(() => {
  vi.useRealTimers();
});

describe('one activation, one step', () => {
  it('steps exactly once for a mouse tap', () => {
    const step = vi.fn();
    render(<Stepper step={step} />);

    mouseTap(target());

    expect(step).toHaveBeenCalledTimes(1);
  });

  it('steps once for a click with no pointer behind it', () => {
    const step = vi.fn();
    render(<Stepper step={step} />);

    // Enter and Space on a focused button produce this; without it keyboard users cannot step.
    fireEvent.click(target());

    expect(step).toHaveBeenCalledTimes(1);
  });

  it('still steps on the NEXT keyboard activation after a mouse tap', () => {
    const step = vi.fn();
    render(<Stepper step={step} />);

    mouseTap(target());
    fireEvent.click(target());

    // The suppression flag is consumed, not latched, so a mouse press cannot disable keyboard.
    expect(step).toHaveBeenCalledTimes(2);
  });

  it('does nothing at all when disabled, by pointer or by keyboard', async () => {
    vi.useFakeTimers();
    const step = vi.fn();
    render(<Stepper step={step} disabled />);
    const el = target();

    fireEvent.pointerDown(el);
    await vi.advanceTimersByTimeAsync(REPEAT_START_MS * 4);
    fireEvent.click(el);

    expect(step).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});

describe('the repeat while it is held', () => {
  it('steps once immediately and then on the accelerating ramp', async () => {
    vi.useFakeTimers();
    const step = vi.fn();
    render(<Stepper step={step} />);
    const el = target();

    fireEvent.pointerDown(el);
    // The first step is the press itself, so the button responds while the first interval runs.
    expect(step).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(REPEAT_START_MS);
    expect(step).toHaveBeenCalledTimes(2);

    // Each interval is shorter than the last, so a flat-rate reading would be behind by now.
    await vi.advanceTimersByTimeAsync(nextRepeatDelay(REPEAT_START_MS));
    expect(step).toHaveBeenCalledTimes(3);

    vi.useRealTimers();
  });

  it('is faster over a long hold than the opening interval would be', async () => {
    vi.useFakeTimers();
    const step = vi.fn();
    render(<Stepper step={step} />);

    fireEvent.pointerDown(target());
    await vi.advanceTimersByTimeAsync(3000);

    // A flat opening rate would give 8.5 steps; the ramp must beat it and cannot beat the floor.
    expect(step.mock.calls.length).toBeGreaterThan(9);
    expect(step.mock.calls.length).toBeLessThanOrEqual(1 + 3000 / REPEAT_FLOOR_MS);

    vi.useRealTimers();
  });

  it.each(['pointerUp', 'pointerLeave', 'pointerCancel'] as const)('stops on %s', async (event) => {
    vi.useFakeTimers();
    const step = vi.fn();
    render(<Stepper step={step} />);
    const el = target();

    fireEvent.pointerDown(el);
    await vi.advanceTimersByTimeAsync(REPEAT_START_MS);
    const stepsAtRelease = step.mock.calls.length;

    // `pointerleave` ends a hold too: a finger that slides off never fires `pointerup`.
    fireEvent[event](el);
    await vi.advanceTimersByTimeAsync(3000);

    expect(step).toHaveBeenCalledTimes(stepsAtRelease);
    vi.useRealTimers();
  });

  it('stops when the button unmounts mid-hold', async () => {
    vi.useFakeTimers();
    const step = vi.fn();
    const view = render(<Stepper step={step} />);

    fireEvent.pointerDown(target());
    view.unmount();
    await vi.advanceTimersByTimeAsync(3000);

    expect(step).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('calls the LATEST step after a re-render', () => {
    const first = vi.fn();
    const second = vi.fn();
    const view = render(<Stepper step={first} />);

    view.rerender(<Stepper step={second} />);
    mouseTap(target());

    // The callback is read through a ref, so the handler bag stays stable across renders.
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});

describe('touch-action', () => {
  it('claims the press without claiming a pan', () => {
    render(<Stepper step={vi.fn()} />);
    expect(target()).toHaveStyle({ touchAction: 'manipulation' });
  });
});
