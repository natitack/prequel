/**
 * A link that previews its target on hover or focus, built on Base UI.
 * The trigger is a real `<a href>`, so without script the preview is only an enhancement.
 */

import type { ReactNode } from 'react';
import { PreviewCard as BasePreviewCard } from '@base-ui/react/preview-card';
import { cva } from 'class-variance-authority';
import { cn } from '../lib/cn';
import { Z_POPOVER } from '../lib/z-index';
import { getPortalContainerRef } from '../lib/portal';

export const previewCardVariants = cva([
  'max-w-sm bg-surface-page border border-border-structural rounded-window shadow-overlay',
  'p-3 font-sans text-sm text-neutral-12',
]);

export interface PreviewCardProps {
  href: string;
  children: ReactNode;
  preview: ReactNode;
  id?: string;
  className?: string;
  previewClassName?: string;
  position?: 'top' | 'bottom';
  /** Open on mount; for a screenshot or a test. */
  defaultOpen?: boolean;
}

export function PreviewCard({
  href,
  children,
  preview,
  id,
  className,
  previewClassName,
  position = 'top',
  defaultOpen,
}: PreviewCardProps) {
  return (
    <BasePreviewCard.Root defaultOpen={defaultOpen}>
      <BasePreviewCard.Trigger href={href} id={id} className={className}>
        {children}
      </BasePreviewCard.Trigger>
      <BasePreviewCard.Portal container={getPortalContainerRef()}>
        {/* On the positioner, the layer that is positioned, as `Popover`'s. */}
        <BasePreviewCard.Positioner side={position} sideOffset={8} style={{ zIndex: Z_POPOVER }}>
          <BasePreviewCard.Popup
            data-preview-card=""
            className={cn(previewCardVariants(), previewClassName)}
          >
            {preview}
          </BasePreviewCard.Popup>
        </BasePreviewCard.Positioner>
      </BasePreviewCard.Portal>
    </BasePreviewCard.Root>
  );
}
