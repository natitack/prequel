/**
 * A menu opened where the reader right-clicks or long-presses, on Base UI's context menu, at
 * `Z_LISTBOX`. Its items are `Menu`'s own, so one list serves this and a "⋯" menu.
 */

import type { ComponentProps, ReactNode } from 'react';
import { ContextMenu as BaseContextMenu } from '@base-ui/react/context-menu';
import { cn } from '../lib/cn';
import { Z_LISTBOX } from '../lib/z-index';
import { getPortalContainerRef } from '../lib/portal';
import { menuVariants } from './Menu';

interface ContextMenuContentProps {
  children: ReactNode;
  className?: string;
}

function ContextMenuRoot(props: ComponentProps<typeof BaseContextMenu.Root>) {
  return <BaseContextMenu.Root {...props} />;
}

/** The area a right-click or long press opens the menu over. It draws a `<div>`, or `render`. */
function ContextMenuTrigger(props: ComponentProps<typeof BaseContextMenu.Trigger>) {
  return <BaseContextMenu.Trigger {...props} />;
}

function ContextMenuContent({ children, className }: ContextMenuContentProps) {
  return (
    <BaseContextMenu.Portal container={getPortalContainerRef()}>
      {/* The positioner is the layer that is positioned, so it carries the z-index. */}
      <BaseContextMenu.Positioner className="outline-none" style={{ zIndex: Z_LISTBOX }}>
        <BaseContextMenu.Popup className={cn(menuVariants(), className)}>
          {children}
        </BaseContextMenu.Popup>
      </BaseContextMenu.Positioner>
    </BaseContextMenu.Portal>
  );
}

interface ContextMenuComponent {
  (props: ComponentProps<typeof BaseContextMenu.Root>): React.JSX.Element;
  Trigger: typeof ContextMenuTrigger;
  Content: typeof ContextMenuContent;
}

export const ContextMenu = ContextMenuRoot as unknown as ContextMenuComponent;
ContextMenu.Trigger = ContextMenuTrigger;
ContextMenu.Content = ContextMenuContent;

export type { ContextMenuContentProps };
