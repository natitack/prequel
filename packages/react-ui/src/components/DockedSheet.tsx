/**
 * A sheet docked to the foot of a column, in the page's flow, resting at one of several snap
 * points. It is not an overlay: the column above gives way and nothing is covered. Its handle is
 * a window splitter: a tap, Enter or Space toggles around rest, Escape returns there, the arrow
 * keys, Home and End step, and a drag lands on the snap nearest its release. A last snap marked
 * `free` stays wherever a drag above the snap below it lets go.
 */

import {
  createContext,
  use,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '../lib/cn';

export const dockedSheetVariants = cva([
  'group/sheet relative flex shrink-0 flex-col bg-surface-page font-sans',
  'border-t border-border-structural',
]);

// The hit area rises above the sheet's edge, so the bar takes no row of the sheet.
export const dockedSheetHandleVariants = cva([
  'absolute -top-6 left-1/2 z-10 flex h-11 w-16 -translate-x-1/2 touch-none select-none',
  'md:-top-3 md:h-8 pointer-coarse:-top-6 pointer-coarse:h-11',
  'cursor-ns-resize items-end justify-center pb-3 rounded-control',
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-8',
]);

export interface DockedSheetSnapPoint {
  id: string;
  label: string;
  /**
   * The last snap only: its height is where a drag lets go, from just above the snap below it up
   * to the room the column gives. Its content fills it.
   */
  free?: boolean;
  /**
   * The snap's least height as any CSS length, `min(70dvh, 40rem)`; content may grow past it. A
   * free snap opens here from a key or a button.
   */
  height?: string;
}

export interface DockedSheetState {
  snap: string;
  /** True while a drag or a settle moves the sheet: every `Reveal` is laid out meanwhile. */
  dragging: boolean;
}

export interface DockedSheetProps {
  snapPoints: readonly DockedSheetSnapPoint[];
  snap: string;
  onSnapChange: (snap: string) => void;
  /** The snap a tap on the handle toggles around and Escape returns to; the first by default. */
  rest?: string;
  handleLabel: string;
  children: ReactNode | ((state: DockedSheetState) => ReactNode);
  className?: string;
}

export interface DockedSheetRevealProps {
  /** The snap from which the children are shown: they are shown there and at every larger one. */
  at: string;
  children: ReactNode;
  className?: string;
}

/** The share of its column the sheet may take, at rest and under a drag. */
const DOCKED_SHEET_ROOM = 0.9;
/** How far above the snap below it a release must be to stay at a free snap's height. */
export const DOCKED_SHEET_FREE_SLOP_PX = 24;
/** A release faster than this (px per ms) goes on to the next snap in its direction. */
const FLICK_SPEED = 0.5;
/** A pointer that moves less than this before it lifts is a press, not a drag. */
const DRAG_SLOP_PX = 4;
/** Past the smallest snap, or the largest that is not free, a drag moves this share as far. */
const RUBBER_BAND = 0.25;
const SETTLE_MS = 240;
const SETTLE_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';

const SheetContext = createContext<{
  ids: readonly string[];
  index: number;
  moving: boolean;
} | null>(null);

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * The snap a release at `released` px lands on, given each snap's height, smallest first: the
 * nearest, or for a flick the next one in its direction.
 */
export function dockedSheetTarget(
  heights: readonly number[],
  released: number,
  speed: number
): number {
  if (heights.length === 0) return 0;
  if (speed < -FLICK_SPEED) {
    const above = heights.findIndex((height) => height > released + 1);
    return above === -1 ? heights.length - 1 : above;
  }
  if (speed > FLICK_SPEED) {
    let below = 0;
    heights.forEach((height, index) => {
      if (height < released - 1) below = index;
    });
    return below;
  }
  let nearest = 0;
  heights.forEach((height, index) => {
    if (Math.abs(height - released) < Math.abs((heights[nearest] ?? 0) - released)) {
      nearest = index;
    }
  });
  return nearest;
}

/** Where a tap goes: from rest a snap up (down, from the largest), from anywhere else to rest. */
function tapTarget(index: number, rest: number, last: number): number {
  if (index !== rest) return rest;
  return rest === last ? rest - 1 : rest + 1;
}

/** A drag's height past its bounds moves a share as far, so an edge gives without a wall. */
function rubberBand(height: number, min: number, max: number): number {
  if (height < min) return min - (min - height) * RUBBER_BAND;
  if (height > max) return max + (height - max) * RUBBER_BAND;
  return height;
}

/** A snap's least height: a free snap's where a drag last left it, else its declared one. */
function declaredHeight(
  point: DockedSheetSnapPoint | undefined,
  freeHeight: number | null
): string {
  if (point?.free && freeHeight !== null) return `${freeHeight}px`;
  return point?.height ?? '';
}

/** A snap's declared height, never past the room the column gives. */
function fitted(declared: string, room: number | null): string {
  if (declared === '' || room === null) return declared;
  if (/^\d+(\.\d+)?px$/.test(declared)) return `${Math.min(parseFloat(declared), room)}px`;
  return `min(${declared}, ${room}px)`;
}

/**
 * The sheet's content height at a snap, measured with each `Reveal` as that snap shows it and put
 * back as it was. The caller has cleared any height the sheet was given.
 */
function contentHeight(element: HTMLElement, index: number): number {
  const reveals = [...element.querySelectorAll<HTMLElement>('[data-reveal-from]')];
  const before = reveals.map((reveal) => reveal.hidden);
  for (const reveal of reveals) {
    const from = Number(reveal.dataset.revealFrom);
    reveal.hidden = from === -1 || from > index;
  }
  const height = element.offsetHeight;
  reveals.forEach((reveal, at) => {
    reveal.hidden = before[at] ?? false;
  });
  return height;
}

function roomOf(element: HTMLElement): number | null {
  const column = element.parentElement?.clientHeight ?? 0;
  return column > 0 ? Math.floor(column * DOCKED_SHEET_ROOM) : null;
}

/** The height a drag holds the sheet at: under the finger, with give past the snaps' bounds. */
function dragHeight(gesture: Drag, clientY: number, free: boolean): number {
  const min = gesture.heights[0] ?? 0;
  const largest = gesture.heights.at(free ? -2 : -1) ?? gesture.room;
  const max = free ? gesture.room : Math.min(largest, gesture.room);
  const height = rubberBand(gesture.startHeight - (clientY - gesture.startY), min, max);
  return clamp(height, 0, gesture.room);
}

interface Drag {
  pointerId: number;
  startY: number;
  startHeight: number;
  lastY: number;
  lastTime: number;
  speed: number;
  moved: boolean;
  /** Each snap's height, measured when the drag starts; a free snap's is where it opens. */
  heights: number[];
  room: number;
}

function DockedSheetRoot({
  snapPoints,
  snap,
  onSnapChange,
  rest,
  handleLabel,
  children,
  className,
}: DockedSheetProps) {
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const settled = useRef<number | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const frame = useRef<number | undefined>(undefined);
  const room = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [settling, setSettling] = useState(false);
  const [freeHeight, setFreeHeight] = useState<number | null>(null);
  // Every release settles, even onto the snap it started from.
  const [landings, setLandings] = useState(0);

  const ids = useMemo(() => snapPoints.map((point) => point.id), [snapPoints]);
  const last = snapPoints.length - 1;
  const index = Math.max(0, ids.indexOf(snap));
  const restIndex = rest === undefined ? 0 : Math.max(0, ids.indexOf(rest));
  const tapped = tapTarget(index, restIndex, last);
  const point = snapPoints[index];
  const moving = dragging || settling;
  const declaredMin = declaredHeight(point, freeHeight);
  const revealed = useMemo(() => ({ ids, index, moving }), [ids, index, moving]);

  const go = useCallback(
    (next: number) => {
      const target = snapPoints[clamp(next, 0, last)];
      if (target && target.id !== snap) onSnapChange(target.id);
    },
    [snapPoints, last, snap, onSnapChange]
  );

  // The height the sheet last stood at, so a change of snap eases from it, and the room its
  // column gives, which caps it.
  useLayoutEffect(() => {
    const element = sheet.current;
    const column = element?.parentElement;
    if (!element || !column || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      settled.current = element.offsetHeight;
      room.current = roomOf(element);
      element.style.maxHeight = room.current === null ? '' : `${room.current}px`;
    });
    observer.observe(element);
    observer.observe(column);
    return () => {
      observer.disconnect();
      clearTimeout(settleTimer.current);
      if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    };
  }, []);

  // Only this effect sets the height at rest, never a style prop, which would wipe the pixels a
  // drag sets. A snap change eases in pixels, since a content height cannot be transitioned to.
  useLayoutEffect(() => {
    const element = sheet.current;
    if (!element || dragging) return;
    clearTimeout(settleTimer.current);
    const from = settled.current;
    const minHeight = fitted(declaredMin, room.current);
    element.style.transition = 'none';
    element.style.height = '';
    element.style.minHeight = minHeight;
    const to = contentHeight(element, index);
    const done = () => {
      element.style.transition = '';
      element.style.height = '';
      element.style.minHeight = minHeight;
      settled.current = to;
      setSettling(false);
    };
    if (from === null || prefersReducedMotion() || Math.abs(from - to) < 1) {
      done();
      return;
    }
    // A min-height would hold the eased height up: it is put back once the sheet arrives.
    element.style.minHeight = '';
    element.style.height = `${from}px`;
    void element.offsetHeight;
    element.style.transition = `height ${SETTLE_MS}ms ${SETTLE_EASE}`;
    element.style.height = `${to}px`;
    setSettling(true);
    settleTimer.current = setTimeout(done, SETTLE_MS);
  }, [index, dragging, declaredMin, landings]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, number | undefined> = {
      ArrowUp: index + 1,
      ArrowRight: index + 1,
      ArrowDown: index - 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: last,
      Enter: tapped,
      ' ': tapped,
      // Unhandled at rest, so a dialog or an app that holds the sheet still hears it.
      Escape: index === restIndex ? undefined : restIndex,
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    go(next);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight: sheet.current?.offsetHeight ?? 0,
      lastY: event.clientY,
      lastTime: event.timeStamp,
      speed: 0,
      moved: false,
      heights: [],
      room: 0,
    };
  };

  /** Measures every snap, then holds the sheet at the height it stood at. */
  const startDrag = (gesture: Drag, element: HTMLDivElement) => {
    clearTimeout(settleTimer.current);
    element.style.transition = 'none';
    element.style.height = '';
    gesture.room = room.current ?? roomOf(element) ?? window.innerHeight * DOCKED_SHEET_ROOM;
    gesture.heights = snapPoints.map((each, at) => {
      element.style.minHeight = fitted(declaredHeight(each, freeHeight), gesture.room);
      return contentHeight(element, at);
    });
    element.style.minHeight = '';
    element.style.height = `${gesture.startHeight}px`;
    setDragging(true);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const gesture = drag.current;
    const element = sheet.current;
    if (!gesture || !element || gesture.pointerId !== event.pointerId) return;
    const travelled = event.clientY - gesture.startY;
    if (!gesture.moved && Math.abs(travelled) < DRAG_SLOP_PX) return;
    if (!gesture.moved) startDrag(gesture, element);
    gesture.moved = true;
    const elapsed = event.timeStamp - gesture.lastTime;
    if (elapsed > 0) gesture.speed = (event.clientY - gesture.lastY) / elapsed;
    gesture.lastY = event.clientY;
    gesture.lastTime = event.timeStamp;
    const height = dragHeight(gesture, event.clientY, snapPoints[last]?.free === true);
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = undefined;
      element.style.height = `${height}px`;
    });
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const gesture = drag.current;
    const element = sheet.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    drag.current = null;
    if (!gesture.moved) {
      if (!cancelled) go(tapped);
      return;
    }
    if (frame.current !== undefined) {
      cancelAnimationFrame(frame.current);
      frame.current = undefined;
    }
    const free = snapPoints[last]?.free === true;
    const released = dragHeight(gesture, event.clientY, free);
    if (element) element.style.height = `${released}px`;
    settled.current = released;
    const below = gesture.heights.at(free ? -2 : -1) ?? 0;
    let target = index;
    if (!cancelled) {
      if (free && released > below + DOCKED_SHEET_FREE_SLOP_PX) {
        target = last;
        setFreeHeight(Math.round(released));
      } else {
        target = dockedSheetTarget(gesture.heights, released, gesture.speed);
      }
    }
    setDragging(false);
    setLandings((count) => count + 1);
    go(target);
  };

  const content =
    typeof children === 'function'
      ? children({ snap: point?.id ?? snap, dragging: moving })
      : children;

  return (
    <div
      ref={sheet}
      data-snap={point?.id}
      data-dragging={dragging ? '' : undefined}
      data-moving={moving ? '' : undefined}
      className={cn(dockedSheetVariants(), className)}
    >
      <div
        role="separator"
        tabIndex={0}
        aria-label={handleLabel}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={index}
        aria-valuetext={point?.label}
        className={dockedSheetHandleVariants()}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => endDrag(event, false)}
        onPointerCancel={(event) => endDrag(event, true)}
      >
        <span className="h-1 w-9 rounded-full bg-border-interactive" aria-hidden />
      </div>
      {/* While the sheet moves, its content keeps its whole height and rides the top edge: the
          bottom edge clips it, so every part moves with the handle as one pane. */}
      <div className="flex min-h-0 flex-auto flex-col overflow-hidden">
        <div className="flex min-h-0 flex-auto flex-col group-data-[moving]/sheet:min-h-max">
          <SheetContext value={revealed}>{content}</SheetContext>
        </div>
      </div>
    </div>
  );
}

function DockedSheetReveal({ at, children, className }: DockedSheetRevealProps) {
  const sheet = use(SheetContext);
  const from = sheet ? sheet.ids.indexOf(at) : -1;
  const shown = sheet !== null && from !== -1 && (sheet.moving || sheet.index >= from);
  // `hidden` keeps children mounted, so an open menu or typed value survives a smaller snap.
  return (
    <div hidden={!shown} data-reveal-from={from} className={className}>
      {children}
    </div>
  );
}

interface DockedSheetComponent {
  (props: DockedSheetProps): React.JSX.Element;
  Reveal: typeof DockedSheetReveal;
}

export const DockedSheet = DockedSheetRoot as DockedSheetComponent;
DockedSheet.Reveal = DockedSheetReveal;
