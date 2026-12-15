import { Button, Tooltip } from '@workers/react-ui';
import Download from 'lucide-react/dist/esm/icons/download.mjs';
import Trash2 from 'lucide-react/dist/esm/icons/trash-2.mjs';

// Tooltip has no `open` prop and opens on hover or focus, so these cards show resting triggers.
// `content` and `shortcut` are exercised even though the bubble only appears on hover.

/** The canonical use: an icon-only button whose meaning comes from its tooltip. */
export function Default() {
  return (
    <div className="flex items-center gap-3">
      <Tooltip content="Export as CSV">
        <Button variant="outline" color="neutral" size="icon" aria-label="Export as CSV">
          <Download size={16} />
        </Button>
      </Tooltip>
      <Tooltip content="Delete activity">
        <Button variant="outline" color="danger" size="icon" aria-label="Delete activity">
          <Trash2 size={16} />
        </Button>
      </Tooltip>
    </div>
  );
}

/** `shortcut` renders a Kbd hint inside the bubble. */
export function WithShortcut() {
  return (
    <div className="flex items-center gap-3">
      <Tooltip content="Save page" shortcut="⌘S">
        <Button variant="solid" color="accent" size="sm">
          Save
        </Button>
      </Tooltip>
      <Tooltip content="Open command palette" shortcut="⌘K">
        <Button variant="outline" color="neutral" size="sm">
          Commands
        </Button>
      </Tooltip>
    </div>
  );
}

/** `position` picks the side, and `disabled` suppresses the tooltip entirely. */
export function PositionsAndDisabled() {
  return (
    <div className="flex items-center gap-3">
      <Tooltip content="Above" position="top">
        <Button variant="outline" color="neutral" size="sm">
          top
        </Button>
      </Tooltip>
      <Tooltip content="Below" position="bottom">
        <Button variant="outline" color="neutral" size="sm">
          bottom
        </Button>
      </Tooltip>
      <Tooltip content="Never shown" disabled>
        <Button variant="ghost" color="neutral" size="sm">
          disabled
        </Button>
      </Tooltip>
    </div>
  );
}
