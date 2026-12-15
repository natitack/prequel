import { IconButton } from '@workers/react-ui';
import type { PreviewMeta } from '../src/registry';
// Deep per-icon imports: the `lucide-react` barrel's 4014 modules stall the preview compiler.
import X from 'lucide-react/dist/esm/icons/x.mjs';
import Download from 'lucide-react/dist/esm/icons/download.mjs';
import Plus from 'lucide-react/dist/esm/icons/plus.mjs';
import SendHorizontal from 'lucide-react/dist/esm/icons/send-horizontal.mjs';
import Wrench from 'lucide-react/dist/esm/icons/wrench.mjs';
import ChevronLeft from 'lucide-react/dist/esm/icons/chevron-left.mjs';
import ChevronRight from 'lucide-react/dist/esm/icons/chevron-right.mjs';
import Settings from 'lucide-react/dist/esm/icons/settings.mjs';

export const meta: PreviewMeta = {
  audit: {
    tap:
      'the TouchTarget story renders a 24px ad-hoc button ON PURPOSE, beside a ' +
      'real IconButton — it is the counter-example the component exists to fix',
  },
};

/** The canonical use: a dismiss affordance that is still 44px on a phone. */
export function Default() {
  return <IconButton label="Dismiss insight" icon={X} variant="ghost" color="neutral" />;
}

/**
 * The size axis. Every row is 44px on mobile — that is the WCAG floor, not an
 * option — so only the desktop value differs.
 */
export function Sizes() {
  return (
    <div className="flex items-center gap-4">
      {(['sm', 'md', 'lg'] as const).map((size) => (
        <div key={size} className="flex flex-col items-center gap-1.5">
          <IconButton label={`Download (${size})`} icon={Download} size={size} variant="outline" />
          <span className="text-xs text-neutral-11">{size}</span>
        </div>
      ))}
    </div>
  );
}

/** It is a Button, so the whole colour and variant vocabulary comes with it. */
export function Variants() {
  return (
    <div className="flex items-center gap-3">
      <IconButton label="Add" icon={Plus} variant="solid" color="accent" />
      <IconButton label="Add" icon={Plus} variant="outline" color="neutral" />
      <IconButton label="Add" icon={Plus} variant="ghost" color="neutral" />
      <IconButton label="Delete" icon={X} variant="outline" color="danger" />
    </div>
  );
}

/** `text` is drawn from `md` up; below it the same button is the glyph alone. */
export function WithText() {
  return (
    <div className="flex items-center gap-2 rounded-surface bg-surface-chrome p-4">
      <IconButton
        label="Tools, 1 of 2 on"
        icon={Wrench}
        text="Tools"
        variant="outline"
        color="neutral"
      />
      <IconButton label="Send message" icon={SendHorizontal} text="Send" />
    </div>
  );
}

/** The contrast it exists to fix: an ad-hoc 24px icon button next to this one. */
export function TouchTarget() {
  return (
    <div className="flex items-center gap-6 rounded-surface bg-surface-chrome p-4">
      <div className="flex flex-col items-center gap-1.5">
        <button
          type="button"
          className="rounded-control border border-destructive-7 bg-surface-page p-1 text-destructive-11"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="h-3.5 w-3.5"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
        <span className="text-xs text-neutral-11">24px, unnamed</span>
      </div>
      <div className="flex flex-col items-center gap-1.5">
        <IconButton label="Dismiss" icon={X} variant="outline" color="neutral" />
        <span className="text-xs text-neutral-11">44px, named</span>
      </div>
    </div>
  );
}

/**
 * `render` draws the same square on a link, so it has an href to open in a new
 * tab. A ghost link to the page on screen (`aria-current="page"`) keeps its fill.
 */
export function AsLink() {
  return (
    <div className="flex items-center gap-1">
      <IconButton
        label="Previous day"
        icon={ChevronLeft}
        variant="ghost"
        render={<a href="#prev" />}
      />
      <IconButton
        label="Next day"
        icon={ChevronRight}
        variant="ghost"
        render={<a href="#next" />}
      />
      <IconButton
        label="Settings"
        icon={Settings}
        variant="ghost"
        color="neutral"
        render={<a href="#settings" aria-current="page" />}
      />
    </div>
  );
}
