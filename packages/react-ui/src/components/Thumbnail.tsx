/**
 * A picture in a frame of its own: it takes the size the caller gives the frame, loads when it
 * nears the screen, and draws a glyph instead when there is no picture or it will not load.
 */

import { useState } from 'react';
import { ImageIcon, type LucideIcon } from 'lucide-react';
import { cva } from 'class-variance-authority';
import { cn } from '../lib/cn';

export const thumbnailVariants = cva(
  'flex items-center justify-center overflow-hidden rounded-control bg-surface-control'
);

export const thumbnailImageVariants = cva('size-full', {
  variants: {
    fit: {
      cover: 'object-cover',
      contain: 'object-contain',
    },
  },
  defaultVariants: { fit: 'cover' },
});

export interface ThumbnailProps {
  src: string | undefined;
  /** What the picture shows. Empty beside text that already names it. */
  alt?: string;
  /** `contain` for a chart or a page, whose edges carry meaning; `cover` crops to fill. */
  fit?: 'cover' | 'contain';
  /** Drawn when there is no picture, or it will not load. */
  fallback?: LucideIcon;
  /** Makes the whole frame a button. `label` then names it. */
  onClick?: () => void;
  label?: string;
  className?: string;
}

export function Thumbnail({
  src,
  alt = '',
  fit = 'cover',
  fallback: Fallback = ImageIcon,
  onClick,
  label,
  className,
}: ThumbnailProps) {
  const [failed, setFailed] = useState<string | undefined>(undefined);
  const shown = src !== undefined && failed !== src;
  const face = shown ? (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailed(src)}
      className={cn(thumbnailImageVariants({ fit }))}
    />
  ) : (
    <Fallback className="size-5 text-neutral-8" aria-hidden />
  );
  if (!onClick) return <div className={cn(thumbnailVariants(), className)}>{face}</div>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn(
        thumbnailVariants(),
        'cursor-pointer transition-shadow hover:ring-2 hover:ring-border-interactive focus-visible:ring-2 focus-visible:ring-primary-8 focus-visible:outline-none',
        className
      )}
    >
      {face}
    </button>
  );
}
