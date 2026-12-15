/**
 * The React binding of `usePress`, as opposed to the arithmetic it stands on (`press.test.ts`).
 * Two paths are not arithmetic and happy-dom can reach them: the keyboard tap, and lost capture.
 * A pointer-only hook leaves Enter doing nothing; binding `onClick` double-fires a mouse press.
 * A reorder drops pointer capture, so the decision on lost capture is asserted here directly.
 * A real compositor is the e2e suites' to cover; these keep the package gate honest.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { usePress, type PressOptions } from '../src/hooks/usePress';
import { HOLD_MS, MOVE_TOLERANCE_PX } from '../src/lib/press';

function Pressable(options: PressOptions) {
  const handlers = usePress(options);
  return (
    <button type="button" {...handlers}>
      press me
    </button>
  );
}

const target = () => screen.getByRole('button', { name: 'press me' });

/** A pointer press that neither moves nor lingers — the browser's tap. */
function mouseTap(el: HTMLElement) {
  fireEvent.pointerDown(el, { pointerId: 1, clientX: 10, clientY: 10 });
  fireEvent.pointerUp(el, { pointerId: 1, clientX: 10, clientY: 10 });
  // The browser synthesises this after every mouse press; omitting it would hide a double fire.
  fireEvent.click(el);
}

beforeEach(() => {
  vi.useRealTimers();
});

describe('the keyboard tap', () => {
  it('fires onTap for a click with no pointer behind it', () => {
    const onTap = vi.fn();
    render(<Pressable onTap={onTap} />);

    fireEvent.click(target());

    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('fires onTap exactly ONCE for a mouse tap, not twice', () => {
    const onTap = vi.fn();
    render(<Pressable onTap={onTap} />);

    mouseTap(target());

    // The click after a tap is the same gesture, not a second one.
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('still fires once on the NEXT keyboard activation after a mouse tap', () => {
    const onTap = vi.fn();
    render(<Pressable onTap={onTap} />);

    mouseTap(target());
    fireEvent.click(target());

    // The suppression flag is consumed, not latched: one mouse press cannot disable the keyboard.
    expect(onTap).toHaveBeenCalledTimes(2);
  });

  it('does not fire when disabled', () => {
    const onTap = vi.fn();
    render(<Pressable onTap={onTap} disabled />);

    fireEvent.click(target());

    expect(onTap).not.toHaveBeenCalled();
  });

  it('does not fire a tap the pointer path already rejected as a drag', () => {
    const onTap = vi.fn();
    const onDrag = vi.fn();
    render(<Pressable onTap={onTap} onDrag={onDrag} />);
    const el = target();

    fireEvent.pointerDown(el, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(el, {
      pointerId: 1,
      clientX: 10 + MOVE_TOLERANCE_PX + 5,
      clientY: 10,
    });
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 10 + MOVE_TOLERANCE_PX + 5, clientY: 10 });
    fireEvent.click(el);

    expect(onDrag).toHaveBeenCalled();
    expect(onTap).not.toHaveBeenCalled();
  });
});

describe('losing pointer capture mid-gesture', () => {
  it('re-takes capture and keeps the drag alive when the element is still there', () => {
    const onDrag = vi.fn();
    const onDragEnd = vi.fn();
    render(<Pressable onDrag={onDrag} onDragEnd={onDragEnd} />);
    const el = target();
    const recapture = vi.spyOn(el, 'setPointerCapture');

    fireEvent.pointerDown(el, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 10, clientY: 10 + MOVE_TOLERANCE_PX + 5 });
    recapture.mockClear();

    // A reorder reinserts the element, so the browser drops capture with the finger still down.
    fireEvent.lostPointerCapture(el, { pointerId: 1, clientX: 10, clientY: 60 });

    expect(recapture).toHaveBeenCalledWith(1);
    // Not ended: a drag that stopped at the first reorder step would move a card one row only.
    expect(onDragEnd).not.toHaveBeenCalled();

    fireEvent.pointerMove(el, { pointerId: 1, clientX: 10, clientY: 120 });
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 10, clientY: 120 });

    expect(onDragEnd).toHaveBeenCalledTimes(1);
    expect(onDragEnd.mock.calls[0]?.[0]).toMatchObject({ dy: 110 });
  });

  it('ENDS the gesture as a completed drag when the element is really gone', () => {
    const onDragEnd = vi.fn();
    render(<Pressable onDrag={vi.fn()} onDragEnd={onDragEnd} />);
    const el = target();

    fireEvent.pointerDown(el, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 10, clientY: 10 + MOVE_TOLERANCE_PX + 5 });

    // Re-capturing a detached element throws, and that is the one case where giving up is right.
    vi.spyOn(el, 'setPointerCapture').mockImplementation(() => {
      throw new Error('InvalidStateError');
    });
    fireEvent.lostPointerCapture(el, { pointerId: 1, clientX: 10, clientY: 90 });

    // Ended as a drag: the travel so far is what the user asked for, so a reorder still commits.
    expect(onDragEnd).toHaveBeenCalledTimes(1);
    expect(onDragEnd.mock.calls[0]?.[0]).toMatchObject({ dy: 80 });
  });

  it('ignores the lostpointercapture that its own release provokes', () => {
    const onTap = vi.fn();
    const onDragEnd = vi.fn();
    render(<Pressable onTap={onTap} onDragEnd={onDragEnd} />);
    const el = target();
    const recapture = vi.spyOn(el, 'setPointerCapture');

    fireEvent.pointerDown(el, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 10, clientY: 10 });
    recapture.mockClear();

    // `finish` releases capture and the browser answers here: the press is null, a no-op.
    fireEvent.lostPointerCapture(el, { pointerId: 1, clientX: 10, clientY: 10 });

    expect(recapture).not.toHaveBeenCalled();
    expect(onDragEnd).not.toHaveBeenCalled();
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('ignores a different pointer entirely', () => {
    const onDragEnd = vi.fn();
    render(<Pressable onDrag={vi.fn()} onDragEnd={onDragEnd} />);
    const el = target();
    const recapture = vi.spyOn(el, 'setPointerCapture');

    fireEvent.pointerDown(el, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 10, clientY: 40 });
    recapture.mockClear();

    fireEvent.lostPointerCapture(el, { pointerId: 9, clientX: 0, clientY: 0 });

    expect(recapture).not.toHaveBeenCalled();
    expect(onDragEnd).not.toHaveBeenCalled();
  });
});

describe('the hold timer', () => {
  it('fires onHold once the press outlasts HOLD_MS', async () => {
    vi.useFakeTimers();
    const onHold = vi.fn();
    const onTap = vi.fn();
    render(<Pressable onHold={onHold} onTap={onTap} />);
    const el = target();

    fireEvent.pointerDown(el, { pointerId: 1, clientX: 10, clientY: 10 });
    await vi.advanceTimersByTimeAsync(HOLD_MS + 10);

    expect(onHold).toHaveBeenCalledTimes(1);

    fireEvent.pointerUp(el, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.click(el);

    // A held press is not also a tap, including through the click path.
    expect(onTap).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});

describe('touch-action', () => {
  it.each([
    ['none', 'manipulation'],
    ['x', 'pan-y'],
    ['y', 'none'],
  ] as const)('axis=%s hands back touch-action: %s', (axis, expected) => {
    // `touch-action` is in the handler bag, so no call site can forget `pan-y`.
    render(<Pressable axis={axis} onTap={vi.fn()} />);
    expect(target()).toHaveStyle({ touchAction: expected });
  });

  it('claims nothing for a press with no drag, by default', () => {
    render(<Pressable onTap={vi.fn()} />);
    expect(target()).toHaveStyle({ touchAction: 'manipulation' });
  });
});

describe('the guards on a gesture in flight', () => {
  it('ignores a pointer press entirely when disabled', async () => {
    vi.useFakeTimers();
    const onHold = vi.fn();
    const onTap = vi.fn();
    render(<Pressable onHold={onHold} onTap={onTap} disabled />);
    const el = target();

    fireEvent.pointerDown(el, { pointerId: 1, clientX: 10, clientY: 10 });
    await vi.advanceTimersByTimeAsync(HOLD_MS + 10);
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 10, clientY: 10 });

    expect(onHold).not.toHaveBeenCalled();
    expect(onTap).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('ignores a SECOND finger rather than re-arming the gesture', () => {
    const onTap = vi.fn();
    render(<Pressable onTap={onTap} />);
    const el = target();

    fireEvent.pointerDown(el, { pointerId: 1, clientX: 10, clientY: 10 });
    // A second pointer during a gesture does nothing at all.
    fireEvent.pointerDown(el, { pointerId: 2, clientX: 80, clientY: 80 });
    fireEvent.pointerUp(el, { pointerId: 2, clientX: 80, clientY: 80 });

    expect(onTap).not.toHaveBeenCalled();

    fireEvent.pointerUp(el, { pointerId: 1, clientX: 10, clientY: 10 });
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('is no tap when the stream is CANCELLED rather than released', () => {
    const onTap = vi.fn();
    render(<Pressable onTap={onTap} />);
    const el = target();

    fireEvent.pointerDown(el, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerCancel(el, { pointerId: 1, clientX: 10, clientY: 10 });

    expect(onTap).not.toHaveBeenCalled();
  });

  it('reports no drag end when nothing ever dragged', () => {
    const onDragEnd = vi.fn();
    render(<Pressable onTap={vi.fn()} onDragEnd={onDragEnd} />);
    const el = target();

    // Movement with no `onDrag` bound is not a drag: `onDragEnd` needs at least one `onDrag`.
    fireEvent.pointerDown(el, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 10 + MOVE_TOLERANCE_PX + 5, clientY: 10 });
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 10 + MOVE_TOLERANCE_PX + 5, clientY: 10 });

    expect(onDragEnd).not.toHaveBeenCalled();
  });

  it('survives an element that refuses pointer capture', () => {
    const onTap = vi.fn();
    render(<Pressable onTap={onTap} />);
    const el = target();
    vi.spyOn(el, 'setPointerCapture').mockImplementation(() => {
      throw new Error('NotSupportedError');
    });
    vi.spyOn(el, 'releasePointerCapture').mockImplementation(() => {
      throw new Error('InvalidStateError');
    });

    fireEvent.pointerDown(el, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 10, clientY: 10 });

    // Capture is absent under happy-dom, so no decision here may depend on it.
    expect(onTap).toHaveBeenCalledTimes(1);
  });
});

describe('a hold and a move in the same gesture', () => {
  it('cancels a PENDING hold once the pointer leaves the tolerance circle', async () => {
    vi.useFakeTimers();
    const onHold = vi.fn();
    render(<Pressable onHold={onHold} onDrag={vi.fn()} />);
    const el = target();

    fireEvent.pointerDown(el, { pointerId: 1, clientX: 10, clientY: 10 });
    await vi.advanceTimersByTimeAsync(Math.floor(HOLD_MS / 2));
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 10, clientY: 10 + MOVE_TOLERANCE_PX + 5 });
    await vi.advanceTimersByTimeAsync(HOLD_MS);

    // The scroll case: the finger moves first, so the hold never fires.
    expect(onHold).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('keeps a hold that has ALREADY fired when the finger then slides', async () => {
    vi.useFakeTimers();
    const onHold = vi.fn();
    const onTap = vi.fn();
    const onDrag = vi.fn();
    render(<Pressable onHold={onHold} onTap={onTap} onDrag={onDrag} />);
    const el = target();

    fireEvent.pointerDown(el, { pointerId: 1, clientX: 10, clientY: 10 });
    await vi.advanceTimersByTimeAsync(HOLD_MS + 10);
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 10, clientY: 10 + MOVE_TOLERANCE_PX + 5 });
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 10, clientY: 10 + MOVE_TOLERANCE_PX + 5 });

    // Holding, then dragging, is one gesture: leaving the circle clears only a pending timer.
    expect(onHold).toHaveBeenCalledTimes(1);
    expect(onDrag).toHaveBeenCalled();
    expect(onTap).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('honours a caller-supplied holdMs', async () => {
    vi.useFakeTimers();
    const onHold = vi.fn();
    render(<Pressable onHold={onHold} holdMs={1000} />);
    const el = target();

    fireEvent.pointerDown(el, { pointerId: 1, clientX: 10, clientY: 10 });
    await vi.advanceTimersByTimeAsync(HOLD_MS + 10);
    expect(onHold).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000);
    expect(onHold).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
