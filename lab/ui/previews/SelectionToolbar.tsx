import Archive from 'lucide-react/dist/esm/icons/archive.mjs';
import ArrowUpDown from 'lucide-react/dist/esm/icons/arrow-up-down.mjs';
import FolderInput from 'lucide-react/dist/esm/icons/folder-input.mjs';
import Link2 from 'lucide-react/dist/esm/icons/link-2.mjs';
import Share2 from 'lucide-react/dist/esm/icons/share-2.mjs';
import Star from 'lucide-react/dist/esm/icons/star.mjs';
import Tag from 'lucide-react/dist/esm/icons/tag.mjs';
import Trash2 from 'lucide-react/dist/esm/icons/trash-2.mjs';
import { Button, ConfirmButton, IconButton, SelectionToolbar } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'column',
  primaryStory: 'Many',
};

// The bar a list shows while a selection is live. It owns the surface, the count
// wording, the polite live region, the cancel control at the head of the row and
// the way the actions wrap; the consumer owns every action and the hint.
// Each story sits at full width, so the wrap can be seen rather than inferred.
const noop = () => {};

/** The canonical use: one thing selected, and a line saying what a tap does now. */
export function One() {
  return (
    <SelectionToolbar
      count={1}
      noun={['exercise', 'exercises']}
      hint="Tap another to group them"
      onCancel={noop}
      actions={
        <Button size="sm" disabled>
          <Link2 className="h-4 w-4" aria-hidden />
          Superset
        </Button>
      }
    />
  );
}

/** Several selected, with the actions that apply to them — a confirmation included. */
export function Many() {
  return (
    <SelectionToolbar
      count={7}
      noun={['exercise', 'exercises']}
      hint="Tap to add or remove"
      onCancel={noop}
      actions={
        <>
          <Button size="sm">
            <Link2 className="h-4 w-4" aria-hidden />
            Superset
          </Button>
          <Button size="sm" variant="outline" color="neutral">
            Routine
          </Button>
          <IconButton label="Reorder exercises" icon={ArrowUpDown} variant="outline" size="sm" />
          <ConfirmButton
            onConfirm={noop}
            title="Remove 7 exercises?"
            description="Their sets are deleted from this workout."
            confirmLabel="Remove"
            confirmColor="danger"
          >
            <IconButton label="Remove selected" icon={Trash2} variant="ghost" size="sm" />
          </ConfirmButton>
        </>
      }
    />
  );
}

/** `status` replaces the count for a mode that is not counting, and needs no actions. */
export function Status() {
  return (
    <SelectionToolbar
      count={3}
      status="Reordering"
      hint="Drag a row, or use the move buttons"
      cancelLabel="Finish reordering"
      onCancel={noop}
    />
  );
}

/** Six actions: the row wraps rather than overflowing, which is what a phone gets. */
export function ActionsWrap() {
  return (
    <SelectionToolbar
      count={12}
      noun={['conversation', 'conversations']}
      hint="Tap to add or remove"
      onCancel={noop}
      actions={
        <>
          <Button size="sm">
            <Tag className="h-4 w-4" aria-hidden />
            Label
          </Button>
          <Button size="sm" variant="outline" color="neutral">
            <Star className="h-4 w-4" aria-hidden />
            Favourite
          </Button>
          <Button size="sm" variant="outline" color="neutral">
            <Share2 className="h-4 w-4" aria-hidden />
            Share
          </Button>
          <Button size="sm" variant="outline" color="neutral">
            Export
          </Button>
          <Button size="sm" variant="outline" color="neutral">
            Move to project
          </Button>
          <ConfirmButton
            onConfirm={noop}
            title="Delete 12 conversations?"
            confirmLabel="Delete"
            confirmColor="danger"
          >
            <IconButton label="Delete selected" icon={Trash2} variant="ghost" size="sm" />
          </ConfirmButton>
        </>
      }
    />
  );
}

function ThreadActions() {
  return (
    <>
      <Button size="sm" variant="outline" color="neutral">
        <FolderInput className="h-4 w-4" aria-hidden />
        Move
      </Button>
      <Button size="sm" variant="outline" color="neutral">
        <Archive className="h-4 w-4" aria-hidden />
        Archive
      </Button>
      <Button size="sm" variant="outline" color="danger">
        <Trash2 className="h-4 w-4" aria-hidden />
        Delete
      </Button>
    </>
  );
}

/** One line where the status and the actions fit side by side, the actions at its end. */
export function OneRow() {
  return (
    <SelectionToolbar
      count={3}
      noun={['thread', 'threads']}
      hint="Tap to add or remove"
      onCancel={noop}
      actions={<ThreadActions />}
    />
  );
}

/** In a narrow column, as in a sidebar, the actions drop beneath the status, still at the end. */
export function Narrow() {
  return (
    <div className="w-full max-w-72">
      <SelectionToolbar
        count={3}
        noun={['thread', 'threads']}
        hint="Tap to add or remove"
        onCancel={noop}
        actions={<ThreadActions />}
      />
    </div>
  );
}
