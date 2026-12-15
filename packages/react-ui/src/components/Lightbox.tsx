/**
 * A picture opened in a window, never the whole screen, or what is opened in its place; its title
 * may be an unbroken path. With `onPrevious` or `onNext` it is a gallery: buttons, keys, a swipe.
 */

import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Dialog, type DialogMaxWidth } from './Dialog';
import { IconButton } from './IconButton';
import { cn } from '../lib/cn';

/** Past this, a drag is a swipe and not a tap that wandered. */
const SWIPE_PX = 48;

/** Tall enough to see, short enough that the title and the buttons under it stay on screen. */
const PICTURE = 'max-h-[min(60dvh,36rem)] max-w-full rounded-control object-contain';

export interface LightboxPictureProps {
  src: string;
  alt: string;
  /** A small copy already on screen, drawn blurred under the picture until it arrives. */
  placeholder?: string;
}

/** A picture sized for the window: whole, centred, never taller than the room left in it. */
function LightboxPicture({ src, alt, placeholder }: LightboxPictureProps) {
  if (placeholder === undefined) {
    return <img src={src} alt={alt} className={cn(PICTURE, 'mx-auto block bg-surface-control')} />;
  }
  return (
    <span className="relative flex min-h-48 items-center justify-center overflow-hidden rounded-control bg-surface-control">
      <img
        src={placeholder}
        alt=""
        aria-hidden
        className="absolute inset-0 size-full object-contain blur-sm"
      />
      <img src={src} alt={alt} className={cn(PICTURE, 'relative')} />
    </span>
  );
}

export interface LightboxProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Names the dialog, and the picture when `alt` is not given. */
  title: string;
  /** The picture. `children` replaces it for something that is not one. */
  src?: string;
  alt?: string;
  children?: ReactNode;
  /** What can be done with it, under the picture. */
  actions?: ReactNode;
  /** Narrower for reading: a line of prose at the full width is too long to follow. */
  maxWidth?: DialogMaxWidth;
  /** Absent at the first. */
  onPrevious?: () => void;
  /** Absent at the last. */
  onNext?: () => void;
  /** Where this one sits, as words: "3 of 412". */
  position?: string;
}

/** Steps through a gallery; a button absent at an end keeps its place, so the others stay put. */
function Stepper({
  onPrevious,
  onNext,
  position,
}: Pick<LightboxProps, 'onPrevious' | 'onNext' | 'position'>) {
  return (
    <div className="flex items-center gap-1">
      <IconButton
        variant="ghost"
        color="neutral"
        size="sm"
        icon={ChevronLeft}
        label="Previous"
        onClick={onPrevious}
        disabled={onPrevious === undefined}
      />
      {position !== undefined && (
        <span className="min-w-16 text-center text-xs tabular-nums text-neutral-11">
          {position}
        </span>
      )}
      <IconButton
        variant="ghost"
        color="neutral"
        size="sm"
        icon={ChevronRight}
        label="Next"
        onClick={onNext}
        disabled={onNext === undefined}
      />
    </div>
  );
}

function LightboxRoot({
  open,
  onOpenChange,
  title,
  src,
  alt,
  children,
  actions,
  maxWidth = '2xl',
  onPrevious,
  onNext,
  position,
}: LightboxProps) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const gallery = onPrevious !== undefined || onNext !== undefined || position !== undefined;
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') onPrevious?.();
    else if (event.key === 'ArrowRight') onNext?.();
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const from = start.current;
    start.current = null;
    if (from === null) return;
    const dx = event.clientX - from.x;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < 2 * Math.abs(event.clientY - from.y)) return;
    if (dx > 0) onPrevious?.();
    else onNext?.();
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      maxWidth={maxWidth}
      className="flex max-h-[calc(100dvh-4rem)] flex-col"
    >
      <Dialog.Header className="shrink-0">
        <span className="min-w-0 [overflow-wrap:anywhere]">{title}</span>
      </Dialog.Header>
      <Dialog.Body className="flex min-h-0 flex-1 flex-col">
        {/* The keys step from the picture or the buttons under it alike. */}
        <div
          className="flex min-h-0 flex-1 flex-col gap-3"
          onKeyDown={gallery ? onKeyDown : undefined}
        >
          <div
            className="min-h-0 flex-1 overflow-auto"
            onPointerDown={
              gallery
                ? (event) => (start.current = { x: event.clientX, y: event.clientY })
                : undefined
            }
            onPointerUp={gallery ? onPointerUp : undefined}
            style={gallery ? { touchAction: 'pan-y pinch-zoom' } : undefined}
          >
            {children ?? (src !== undefined && <LightboxPicture src={src} alt={alt ?? title} />)}
          </div>
          {(gallery || actions) && (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
              {gallery ? (
                <Stepper onPrevious={onPrevious} onNext={onNext} position={position} />
              ) : (
                <span />
              )}
              {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
            </div>
          )}
        </div>
      </Dialog.Body>
    </Dialog>
  );
}

export const Lightbox = Object.assign(LightboxRoot, { Picture: LightboxPicture });
