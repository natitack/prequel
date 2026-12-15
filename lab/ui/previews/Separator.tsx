import { Separator } from '@workers/react-ui';

// `decorative` sets only the accessibility semantics: `false` exposes a real separator role.

/** The canonical use: a horizontal rule between two blocks of content. */
export function Default() {
  return (
    <div className="max-w-sm">
      <p className="text-sm text-neutral-12">Weekly summary</p>
      <Separator className="my-3" />
      <p className="text-sm text-neutral-11">Five sessions, 48.2 km total.</p>
    </div>
  );
}

/** The primary variant axis: colour emphasis. */
export function Colors() {
  return (
    <div className="flex max-w-sm flex-col gap-4">
      <div>
        <span className="text-xs text-neutral-11">accent</span>
        <Separator color="accent" className="mt-1" />
      </div>
      <div>
        <span className="text-xs text-neutral-11">neutral</span>
        <Separator color="neutral" className="mt-1" />
      </div>
      <div>
        <span className="text-xs text-neutral-11">muted</span>
        <Separator color="muted" className="mt-1" />
      </div>
    </div>
  );
}

/** Vertical orientation needs a sized, flex-row parent to be visible. */
export function Vertical() {
  return (
    <div className="flex h-8 items-center gap-4">
      <span className="text-sm text-neutral-12">Overview</span>
      <Separator orientation="vertical" />
      <span className="text-sm text-neutral-12">Activity</span>
      <Separator orientation="vertical" />
      <span className="text-sm text-neutral-12">Settings</span>
    </div>
  );
}

/** `decorative={false}` exposes it to assistive tech as a real separator. */
export function Semantic() {
  return (
    <div className="max-w-sm">
      <p className="text-sm text-neutral-12">Account</p>
      <Separator decorative={false} className="my-3" />
      <p className="text-sm text-neutral-12">Danger zone</p>
    </div>
  );
}
