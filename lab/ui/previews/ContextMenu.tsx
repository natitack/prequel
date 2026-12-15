import { ContextMenu, Menu } from '@workers/react-ui';
import Copy from 'lucide-react/dist/esm/icons/copy.mjs';
import Pencil from 'lucide-react/dist/esm/icons/pencil.mjs';
import Trash2 from 'lucide-react/dist/esm/icons/trash-2.mjs';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'single', minHeight: 420 };

// The items are `Menu`'s own: one list serves a right-click and a "⋯" button.

/** Right-click the area, press the menu key on it, or long-press it on a touch screen. */
export function Default() {
  return (
    <ContextMenu>
      <ContextMenu.Trigger className="grid h-64 w-full max-w-sm place-items-center rounded-surface border border-dashed border-border-interactive text-sm text-neutral-11">
        Right-click here
      </ContextMenu.Trigger>
      <ContextMenu.Content>
        <Menu.Item>
          <Pencil aria-hidden className="size-4 shrink-0" />
          Rename
        </Menu.Item>
        <Menu.Item>
          <Copy aria-hidden className="size-4 shrink-0" />
          Copy path
        </Menu.Item>
        <Menu.Separator />
        <Menu.Item tone="danger">
          <Trash2 aria-hidden className="size-4 shrink-0" />
          Delete
        </Menu.Item>
      </ContextMenu.Content>
    </ContextMenu>
  );
}
