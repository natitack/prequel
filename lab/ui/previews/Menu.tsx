import { Button, Drawer, Menu } from '@workers/react-ui';
import Download from 'lucide-react/dist/esm/icons/download.mjs';
import EllipsisVertical from 'lucide-react/dist/esm/icons/ellipsis-vertical.mjs';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
  minHeight: 600,
};

// Compound dropdown on Base UI's props: Trigger, Content, Item, Group, Label and the rest.
// `defaultOpen` shows the open list in a screenshot; `meta` pins layout:'single' for the portal.
// A `Menu.Label` outside a `Menu.Group` or `Menu.RadioGroup` throws, which blanks the whole menu
// with no visible error.

/** The canonical use: an overflow menu, shown open. */
export function Default() {
  return (
    <Menu defaultOpen>
      <Menu.Trigger>
        <Button variant="outline" color="neutral" size="icon" aria-label="More actions">
          <EllipsisVertical size={16} />
        </Button>
      </Menu.Trigger>
      <Menu.Content>
        <Menu.Item>Open activity</Menu.Item>
        <Menu.Item>Duplicate</Menu.Item>
        <Menu.Item>
          Export as CSV
          <Menu.Shortcut>⌘E</Menu.Shortcut>
        </Menu.Item>
        <Menu.Separator />
        <Menu.Item>Delete activity</Menu.Item>
      </Menu.Content>
    </Menu>
  );
}

/** Grouped items under labels, with separators between groups. */
export function Grouped() {
  return (
    <Menu defaultOpen>
      <Menu.Trigger>
        <Button variant="outline" color="neutral" size="sm" leftIcon={Download}>
          Export
        </Button>
      </Menu.Trigger>
      <Menu.Content>
        <Menu.Group>
          <Menu.Label>Documents</Menu.Label>
          <Menu.Item>PDF report</Menu.Item>
          <Menu.Item>Markdown</Menu.Item>
        </Menu.Group>
        <Menu.Separator />
        <Menu.Group>
          <Menu.Label>Raw data</Menu.Label>
          <Menu.Item>CSV — activities</Menu.Item>
          <Menu.Item>CSV — daily summary</Menu.Item>
        </Menu.Group>
      </Menu.Content>
    </Menu>
  );
}

/** Checkbox items for independent toggles. */
export function WithCheckboxItems() {
  return (
    <Menu defaultOpen>
      <Menu.Trigger>
        <Button variant="outline" color="neutral" size="sm">
          Columns
        </Button>
      </Menu.Trigger>
      <Menu.Content>
        <Menu.Group>
          <Menu.Label>Visible columns</Menu.Label>
          <Menu.CheckboxItem checked>Distance</Menu.CheckboxItem>
          <Menu.CheckboxItem checked>Pace</Menu.CheckboxItem>
          <Menu.CheckboxItem>Elevation</Menu.CheckboxItem>
          <Menu.CheckboxItem>Heart rate</Menu.CheckboxItem>
        </Menu.Group>
      </Menu.Content>
    </Menu>
  );
}

/** A radio group for a single-choice setting. */
export function WithRadioGroup() {
  return (
    <Menu defaultOpen>
      <Menu.Trigger>
        <Button variant="outline" color="neutral" size="sm">
          Sort by
        </Button>
      </Menu.Trigger>
      <Menu.Content>
        {/* Label lives inside the RadioGroup — it is a group part. */}
        <Menu.RadioGroup value="date">
          <Menu.Label>Sort activities</Menu.Label>
          <Menu.RadioItem value="date">Most recent</Menu.RadioItem>
          <Menu.RadioItem value="distance">Longest distance</Menu.RadioItem>
          <Menu.RadioItem value="pace">Fastest pace</Menu.RadioItem>
        </Menu.RadioGroup>
      </Menu.Content>
    </Menu>
  );
}

/**
 * A menu opened from inside a `Drawer` paints above it: an open menu is layered
 * at `Z_LISTBOX`, over the modal stack, like a `Select` listbox.
 */
export function InsideADrawer() {
  return (
    <Drawer isOpen onClose={() => undefined} title="Conversations">
      <Menu defaultOpen>
        <Menu.Trigger>
          <Button variant="outline" color="neutral" size="sm">
            Account
          </Button>
        </Menu.Trigger>
        <Menu.Content align="start">
          <Menu.RadioGroup value="system">
            <Menu.Label>Theme</Menu.Label>
            <Menu.RadioItem value="system">System</Menu.RadioItem>
            <Menu.RadioItem value="light">Light</Menu.RadioItem>
            <Menu.RadioItem value="dark">Dark</Menu.RadioItem>
          </Menu.RadioGroup>
          <Menu.Separator />
          <Menu.Item>Sign out</Menu.Item>
        </Menu.Content>
      </Menu>
    </Drawer>
  );
}
