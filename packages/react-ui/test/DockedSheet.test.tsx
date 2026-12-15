/**
 * Tests for DockedSheet.
 *
 * happy-dom lays nothing out, so `layOut` stands in for the browser: the sheet
 * is 100px, and 60px more for each `Reveal` it shows, or the height a drag or
 * a free snap gives it. What is tested is which snap the sheet rests at, what
 * each snap shows, and how the handle moves it. The feel is the lab's
 * (`previews/DockedSheet.tsx`).
 */
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { createEvent, render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  DOCKED_SHEET_FREE_SLOP_PX,
  DockedSheet,
  dockedSheetTarget,
  type DockedSheetSnapPoint,
} from '../src/components/DockedSheet';
import { installMatchMedia } from '../src/test-setup';

const SNAPS: DockedSheetSnapPoint[] = [
  { id: 'compact', label: 'Message only' },
  { id: 'options', label: 'With options' },
  // happy-dom's CSSOM drops `min()`; a browser takes any length.
  { id: 'tall', label: 'Tall', free: true, height: '30rem' },
];

const px = (value: string) => (value.endsWith('px') ? parseFloat(value) : 0);

/** The browser's layout, for the sheet only: see the file's comment. */
function layOut() {
  return vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
    this: HTMLElement
  ) {
    if (!this.hasAttribute('data-snap')) return 0;
    if (this.style.height) return px(this.style.height);
    const shown = [...this.querySelectorAll<HTMLElement>('[data-reveal-from]')].filter(
      (reveal) => !reveal.hidden
    );
    return Math.max(100 + 60 * shown.length, px(this.style.minHeight));
  });
}

let layout: ReturnType<typeof layOut>;
beforeEach(() => {
  layout = layOut();
});
afterEach(() => layout.mockRestore());

/** The same snaps with a last one of fixed height: a drag never rests between them. */
const FIXED_SNAPS: DockedSheetSnapPoint[] = [
  ...SNAPS.slice(0, 2),
  { id: 'tall', label: 'Tall', height: '400px' },
];

function Sheet({
  initial = 'compact',
  onSnapChange,
  snapPoints = SNAPS,
  rest,
}: {
  initial?: string;
  onSnapChange?: (snap: string) => void;
  snapPoints?: DockedSheetSnapPoint[];
  rest?: string;
}) {
  const [snap, setSnap] = useState(initial);
  return (
    <DockedSheet
      snapPoints={snapPoints}
      snap={snap}
      rest={rest}
      onSnapChange={(next) => {
        onSnapChange?.(next);
        setSnap(next);
      }}
      handleLabel="Message box size"
    >
      {({ snap: shown, dragging }) => (
        <>
          <p>
            Field at {shown}
            {dragging ? ', dragging' : ''}
          </p>
          <DockedSheet.Reveal at="options">
            <button type="button">Model</button>
          </DockedSheet.Reveal>
        </>
      )}
    </DockedSheet>
  );
}

const handle = () => screen.getByRole('separator', { name: 'Message box size' });
const options = () => screen.getByRole('button', { name: 'Model', hidden: true });

const sheetOf = (container: HTMLElement) => container.firstElementChild as HTMLElement;

/** A pointer event at `at` ms, so a drag's speed is the test's to set. */
function pointer(
  type: 'pointerDown' | 'pointerMove' | 'pointerUp' | 'pointerCancel',
  clientY: number,
  at: number
) {
  const event = createEvent[type](handle(), { pointerId: 1, button: 0, clientY });
  Object.defineProperty(event, 'timeStamp', { value: at });
  fireEvent(handle(), event);
}

/** A slow drag, half a second a leg: never a flick. */
function drag(from: number, to: number, end: 'up' | 'cancel' = 'up') {
  pointer('pointerDown', from, 0);
  pointer('pointerMove', (from + to) / 2, 500);
  pointer('pointerMove', to, 1000);
  pointer(end === 'up' ? 'pointerUp' : 'pointerCancel', to, 1500);
}

describe('DockedSheet', () => {
  describe('the handle', () => {
    it('is a focusable window splitter whose value is the snap', () => {
      render(<Sheet initial="options" />);
      expect(handle()).toHaveAttribute('tabindex', '0');
      expect(handle()).toHaveAttribute('aria-orientation', 'horizontal');
      expect(handle()).toHaveAttribute('aria-valuemin', '0');
      expect(handle()).toHaveAttribute('aria-valuemax', '2');
      expect(handle()).toHaveAttribute('aria-valuenow', '1');
      expect(handle()).toHaveAttribute('aria-valuetext', 'With options');
    });

    it('steps with the arrow keys, Home and End, and stops at either end', () => {
      render(<Sheet />);
      fireEvent.keyDown(handle(), { key: 'ArrowUp' });
      expect(handle()).toHaveAttribute('aria-valuetext', 'With options');
      fireEvent.keyDown(handle(), { key: 'End' });
      expect(handle()).toHaveAttribute('aria-valuetext', 'Tall');
      fireEvent.keyDown(handle(), { key: 'ArrowRight' });
      expect(handle()).toHaveAttribute('aria-valuetext', 'Tall');
      fireEvent.keyDown(handle(), { key: 'ArrowDown' });
      expect(handle()).toHaveAttribute('aria-valuetext', 'With options');
      fireEvent.keyDown(handle(), { key: 'Home' });
      expect(handle()).toHaveAttribute('aria-valuetext', 'Message only');
      fireEvent.keyDown(handle(), { key: 'ArrowLeft' });
      expect(handle()).toHaveAttribute('aria-valuetext', 'Message only');
    });

    it('rests at the first snap by default: Enter or Space goes a snap up, and back from anywhere', () => {
      render(<Sheet />);
      fireEvent.keyDown(handle(), { key: 'Enter' });
      expect(handle()).toHaveAttribute('aria-valuetext', 'With options');
      fireEvent.keyDown(handle(), { key: ' ' });
      expect(handle()).toHaveAttribute('aria-valuetext', 'Message only');
      fireEvent.keyDown(handle(), { key: 'End' });
      fireEvent.keyDown(handle(), { key: 'Enter' });
      expect(handle()).toHaveAttribute('aria-valuetext', 'Message only');
    });

    it('toggles around a rest in the middle, never on to the next snap', () => {
      render(<Sheet rest="options" initial="options" />);
      fireEvent.keyDown(handle(), { key: 'Enter' });
      expect(handle()).toHaveAttribute('aria-valuetext', 'Tall');
      fireEvent.keyDown(handle(), { key: 'Enter' });
      expect(handle()).toHaveAttribute('aria-valuetext', 'With options');
      fireEvent.keyDown(handle(), { key: 'Home' });
      fireEvent.keyDown(handle(), { key: ' ' });
      expect(handle()).toHaveAttribute('aria-valuetext', 'With options');
    });

    it('toggles a rest at the largest snap with the one below it', () => {
      render(<Sheet rest="tall" initial="tall" />);
      fireEvent.keyDown(handle(), { key: 'Enter' });
      expect(handle()).toHaveAttribute('aria-valuetext', 'With options');
      fireEvent.keyDown(handle(), { key: 'Enter' });
      expect(handle()).toHaveAttribute('aria-valuetext', 'Tall');
    });

    it('rests at the first snap when `rest` names none of them', () => {
      render(<Sheet rest="nowhere" initial="tall" />);
      fireEvent.keyDown(handle(), { key: 'Enter' });
      expect(handle()).toHaveAttribute('aria-valuetext', 'Message only');
    });

    it('goes back to rest on Escape, and passes Escape on when already there', () => {
      const seen = vi.fn();
      const listener = (event: KeyboardEvent) => seen(event.defaultPrevented);
      document.addEventListener('keydown', listener);
      try {
        const onSnapChange = vi.fn();
        render(<Sheet rest="options" initial="tall" onSnapChange={onSnapChange} />);
        fireEvent.keyDown(handle(), { key: 'Escape' });
        expect(handle()).toHaveAttribute('aria-valuetext', 'With options');
        expect(seen).toHaveBeenLastCalledWith(true);

        fireEvent.keyDown(handle(), { key: 'Escape' });
        expect(onSnapChange).toHaveBeenCalledOnce();
        expect(seen).toHaveBeenCalledTimes(2);
        expect(seen).toHaveBeenLastCalledWith(false);

        fireEvent.keyDown(handle(), { key: 'Home' });
        fireEvent.keyDown(handle(), { key: 'Escape' });
        expect(handle()).toHaveAttribute('aria-valuetext', 'With options');
      } finally {
        document.removeEventListener('keydown', listener);
      }
    });

    it('leaves every other key alone', () => {
      const onSnapChange = vi.fn();
      render(<Sheet onSnapChange={onSnapChange} />);
      fireEvent.keyDown(handle(), { key: 'Tab' });
      expect(onSnapChange).not.toHaveBeenCalled();
    });

    it('takes a press without a drag as Enter: a snap up from rest, and back from anywhere', () => {
      const press = () => {
        fireEvent.pointerDown(handle(), { pointerId: 1, button: 0, clientY: 500 });
        fireEvent.pointerMove(handle(), { pointerId: 1, clientY: 502 });
        fireEvent.pointerUp(handle(), { pointerId: 1, clientY: 502 });
      };
      render(<Sheet rest="options" initial="options" />);
      press();
      expect(handle()).toHaveAttribute('aria-valuetext', 'Tall');
      press();
      expect(handle()).toHaveAttribute('aria-valuetext', 'With options');
      fireEvent.keyDown(handle(), { key: 'Home' });
      press();
      expect(handle()).toHaveAttribute('aria-valuetext', 'With options');
    });

    it('overhangs the sheet less for a mouse from md, and keeps 44px under a coarse pointer', () => {
      render(<Sheet />);
      expect(handle().className.split(' ')).toEqual(
        expect.arrayContaining([
          '-top-6',
          'h-11',
          'md:-top-3',
          'md:h-8',
          'pointer-coarse:-top-6',
          'pointer-coarse:h-11',
        ])
      );
    });

    it('ignores a secondary button and another pointer', () => {
      const onSnapChange = vi.fn();
      render(<Sheet onSnapChange={onSnapChange} />);
      fireEvent.pointerDown(handle(), { pointerId: 1, button: 2, clientY: 500 });
      fireEvent.pointerUp(handle(), { pointerId: 1, clientY: 300 });
      fireEvent.pointerDown(handle(), { pointerId: 1, button: 0, clientY: 500 });
      fireEvent.pointerMove(handle(), { pointerId: 2, clientY: 300 });
      fireEvent.pointerUp(handle(), { pointerId: 2, clientY: 300 });
      expect(onSnapChange).not.toHaveBeenCalled();
    });
  });

  describe('a drag', () => {
    it('lands on the snap nearest its release', () => {
      render(<Sheet />);
      // 100px at compact, 160px with the options: 140px is nearer the options.
      drag(500, 460);
      expect(handle()).toHaveAttribute('aria-valuetext', 'With options');
      drag(500, 540);
      expect(handle()).toHaveAttribute('aria-valuetext', 'Message only');
      drag(500, 480);
      expect(handle()).toHaveAttribute('aria-valuetext', 'Message only');
    });

    it('stays at a free snap where a release above the snap below it lets go', () => {
      const { container } = render(<Sheet initial="options" />);
      const sheet = sheetOf(container);
      drag(500, 500 - 40 - DOCKED_SHEET_FREE_SLOP_PX - 1);
      expect(handle()).toHaveAttribute('aria-valuetext', 'Tall');
      expect(sheet.style.minHeight).toBe('225px');
      expect(sheet.style.height).toBe('');
      // Within the slop of the snap below, it is that snap.
      drag(500, 500 + 225 - 160 - DOCKED_SHEET_FREE_SLOP_PX + 1);
      expect(handle()).toHaveAttribute('aria-valuetext', 'With options');
    });

    it('lands on a last snap of fixed height at that height, never between it and the one below', async () => {
      const { container } = render(<Sheet initial="options" snapPoints={FIXED_SNAPS} />);
      const sheet = sheetOf(container);
      expect(sheet.style.minHeight).toBe('');
      // 160px at the options and 400px tall: a release at 300px is nearer the tall snap.
      drag(500, 360);
      expect(handle()).toHaveAttribute('aria-valuetext', 'Tall');
      await waitFor(() => expect(sheet.style.minHeight).toBe('400px'));
      // A release at 250px is nearer the options, where a free snap would have stayed.
      drag(500, 650);
      expect(handle()).toHaveAttribute('aria-valuetext', 'With options');
      await waitFor(() => expect(sheet.style.height).toBe(''));
      expect(sheet.style.minHeight).toBe('');
    });

    it('opens a last snap of fixed height at its height from a key', async () => {
      const { container } = render(<Sheet initial="options" snapPoints={FIXED_SNAPS} />);
      fireEvent.keyDown(handle(), { key: 'End' });
      await waitFor(() => expect(sheetOf(container).style.minHeight).toBe('400px'));
    });

    it('never goes past the room its column gives, however far it is dragged', () => {
      const { container } = render(<Sheet initial="options" />);
      drag(500, -2000);
      // happy-dom's column has no height, so the room is 90% of its 768px window.
      expect(sheetOf(container).style.minHeight).toBe(`${Math.floor(768 * 0.9)}px`);
    });

    it('lays out every Reveal while it moves, so the edge uncovers it rather than it appearing', () => {
      const { container } = render(<Sheet />);
      expect(options()).not.toBeVisible();
      pointer('pointerDown', 500, 0);
      pointer('pointerMove', 490, 500);
      expect(options()).toBeVisible();
      expect(sheetOf(container)).toHaveAttribute('data-moving');
      expect(screen.getByText('Field at compact, dragging')).toBeInTheDocument();
      // Nothing has landed yet: the handle still says where the sheet rests.
      expect(handle()).toHaveAttribute('aria-valuetext', 'Message only');
      expect(sheetOf(container).style.height).toBe('100px');
      pointer('pointerUp', 490, 1000);
      expect(handle()).toHaveAttribute('aria-valuetext', 'Message only');
    });

    it('settles before a Reveal its snap does not show goes', async () => {
      const { container } = render(<Sheet initial="options" />);
      drag(500, 540);
      expect(handle()).toHaveAttribute('aria-valuetext', 'Message only');
      // Eased down with the options still laid out, so the edge covers them.
      expect(options()).toBeVisible();
      await waitFor(() => expect(options()).not.toBeVisible());
      expect(sheetOf(container)).not.toHaveAttribute('data-moving');
      expect(sheetOf(container).style.height).toBe('');
    });

    it('goes back where it started when the pointer is cancelled', () => {
      const onSnapChange = vi.fn();
      render(<Sheet onSnapChange={onSnapChange} />);
      drag(500, 300, 'cancel');
      expect(onSnapChange).not.toHaveBeenCalled();
      expect(screen.getByText(/^Field at compact/)).toBeInTheDocument();
    });
  });

  describe('dockedSheetTarget', () => {
    const heights = [100, 160, 400];

    it('takes the nearest snap, the smaller on a tie', () => {
      expect(dockedSheetTarget(heights, 120, 0)).toBe(0);
      expect(dockedSheetTarget(heights, 130, 0)).toBe(0);
      expect(dockedSheetTarget(heights, 140, 0)).toBe(1);
      expect(dockedSheetTarget(heights, 900, 0)).toBe(2);
      expect(dockedSheetTarget(heights, 0, 0)).toBe(0);
      expect(dockedSheetTarget([], 100, 0)).toBe(0);
    });

    it('takes a flick on to the next snap in its direction', () => {
      expect(dockedSheetTarget(heights, 165, -0.8)).toBe(2);
      expect(dockedSheetTarget(heights, 150, 0.8)).toBe(0);
      expect(dockedSheetTarget(heights, 150, 0.2)).toBe(1);
      expect(dockedSheetTarget(heights, 900, -0.8)).toBe(2);
      expect(dockedSheetTarget(heights, 50, 0.8)).toBe(0);
    });
  });

  describe('what each snap shows', () => {
    it('hides a Reveal below its snap, out of the tab order, and keeps it mounted', () => {
      render(<Sheet />);
      expect(options()).not.toBeVisible();
      fireEvent.keyDown(handle(), { key: 'ArrowUp' });
      expect(options()).toBeVisible();
      fireEvent.keyDown(handle(), { key: 'End' });
      expect(options()).toBeVisible();
    });

    it('hides a Reveal whose snap it does not have, and one outside a sheet', () => {
      render(
        <>
          <DockedSheet snapPoints={SNAPS} snap="tall" onSnapChange={() => {}} handleLabel="Size">
            <DockedSheet.Reveal at="nowhere">
              <p>Lost</p>
            </DockedSheet.Reveal>
          </DockedSheet>
          <DockedSheet.Reveal at="options">
            <p>Orphan</p>
          </DockedSheet.Reveal>
        </>
      );
      expect(screen.getByText('Lost')).not.toBeVisible();
      expect(screen.getByText('Orphan')).not.toBeVisible();
    });

    it('opens a free snap at its height from a key, and hands the height back at the next', async () => {
      const { container } = render(<Sheet initial="tall" />);
      const sheet = sheetOf(container);
      expect(sheet).toHaveAttribute('data-snap', 'tall');
      expect(sheet.style.minHeight).toBe('30rem');
      fireEvent.keyDown(handle(), { key: 'Home' });
      expect(sheet).toHaveAttribute('data-snap', 'compact');
      // Eased in pixels first, then handed back to the content.
      expect(sheet.style.height).toBe('100px');
      await waitFor(() => expect(sheet.style.height).toBe(''));
      expect(sheet.style.minHeight).toBe('');
      expect(sheet.style.transition).toBe('');
    });

    it('opens a free snap from a key at the height a drag last left it', () => {
      const { container } = render(<Sheet initial="options" />);
      drag(500, 300);
      expect(sheetOf(container).style.minHeight).toBe('360px');
      fireEvent.keyDown(handle(), { key: 'Home' });
      fireEvent.keyDown(handle(), { key: 'End' });
      expect(sheetOf(container).style.minHeight).toBe('360px');
    });

    it('moves at once for a reader who asks for less motion', () => {
      installMatchMedia((query) => query.includes('reduce'));
      const { container } = render(<Sheet initial="tall" />);
      const sheet = sheetOf(container);
      fireEvent.keyDown(handle(), { key: 'Home' });
      expect(sheet.style.height).toBe('');
      expect(sheet.style.transition).toBe('');
    });

    it('draws plain children as given', () => {
      render(
        <DockedSheet snapPoints={SNAPS} snap="compact" onSnapChange={() => {}} handleLabel="Size">
          <p>Plain</p>
        </DockedSheet>
      );
      expect(screen.getByText('Plain')).toBeVisible();
    });
  });
});
