import { Button } from '@workers/react-ui';

// Deep per-icon imports, not `from 'lucide-react'`: the barrel's 4014 modules stall the
// preview compiler. See lab/ui/README.md.
import ArrowRight from 'lucide-react/dist/esm/icons/arrow-right.mjs';
import Download from 'lucide-react/dist/esm/icons/download.mjs';
import Plus from 'lucide-react/dist/esm/icons/plus.mjs';
import RefreshCw from 'lucide-react/dist/esm/icons/refresh-cw.mjs';
import Trash2 from 'lucide-react/dist/esm/icons/trash-2.mjs';

/** The canonical use: a primary action beside a secondary one. */
export function Default() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="solid" color="accent">
        Save changes
      </Button>
      <Button variant="outline" color="neutral">
        Cancel
      </Button>
    </div>
  );
}

/** The primary variant axis — the four ways a button can be drawn. */
export function Variants() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="solid" color="accent">
        Solid
      </Button>
      <Button variant="outline" color="accent">
        Outline
      </Button>
      <Button variant="ghost" color="accent">
        Ghost
      </Button>
      <Button variant="link" color="accent">
        Link
      </Button>
    </div>
  );
}

/** Semantic colour intents, drawn solid so the OKLCH step-9 scales are visible. */
export function Colors() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="solid" color="accent">
        Publish
      </Button>
      <Button variant="solid" color="neutral">
        Archive
      </Button>
      <Button variant="solid" color="accent">
        Approve
      </Button>
      <Button variant="solid" color="info">
        Details
      </Button>
      <Button variant="solid" color="warning">
        Review
      </Button>
      <Button variant="solid" color="danger">
        Delete
      </Button>
    </div>
  );
}

/** Size presets. `icon` is the square form for an icon-only button. */
export function Sizes() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="solid" color="accent" size="sm">
        Small
      </Button>
      <Button variant="solid" color="accent" size="md">
        Medium
      </Button>
      <Button variant="solid" color="accent" size="lg">
        Large
      </Button>
      <Button variant="solid" color="accent" size="icon" aria-label="Add item">
        <Plus size={16} />
      </Button>
    </div>
  );
}

/** Leading and trailing icons take a Lucide component, not an element. */
export function WithIcons() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="solid" color="accent" leftIcon={Plus}>
        New activity
      </Button>
      <Button variant="outline" color="neutral" leftIcon={Download}>
        Export CSV
      </Button>
      <Button variant="ghost" color="accent" rightIcon={ArrowRight}>
        Continue
      </Button>
      <Button variant="outline" color="danger" leftIcon={Trash2}>
        Delete report
      </Button>
    </div>
  );
}

/** Statically-renderable states: loading (with its own label), disabled, full width. */
export function States() {
  return (
    <div className="flex flex-col items-start gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="solid" color="accent" loading loadingText="Saving…">
          Save changes
        </Button>
        <Button variant="outline" color="neutral" leftIcon={RefreshCw} loading>
          Sync
        </Button>
        <Button variant="solid" color="accent" disabled>
          Unavailable
        </Button>
      </div>
      <Button variant="solid" color="accent" fullWidth>
        Continue to checkout
      </Button>
    </div>
  );
}

/**
 * `render` draws a button on a link and keeps the link's semantics. A disabled
 * or loading link leaves the tab order and swallows its click.
 */
export function AsLink() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="outline" color="neutral" rightIcon={ArrowRight} render={<a href="#next" />}>
        Next week
      </Button>
      <Button variant="ghost" color="neutral" render={<a href="#today" aria-current="page" />}>
        Today
      </Button>
      <Button variant="solid" color="accent" disabled render={<a href="#export" />}>
        Export
      </Button>
    </div>
  );
}
