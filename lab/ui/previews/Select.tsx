import {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workers/react-ui';

// Base UI listbox: Select > SelectTrigger > SelectValue, plus a portalled SelectContent.
// `items` maps each value to its label, so the closed trigger can show it. It must be stable:
// a new identity each render loops Base UI's layout effect into a max-depth error.
// The DS's Select does not forward `open`/`defaultOpen`, so the open list never renders statically.
const VISIBILITY = { public: 'Public', authenticated: 'Authenticated', admin: 'Admin only' };
const UNITS = { metric: 'Metric (km)', imperial: 'Imperial (mi)' };
const noop = () => {};

/** The canonical composition. */
export function Default() {
  return (
    <div className="max-w-xs">
      <label htmlFor="select-visibility" className="mb-1 block text-xs font-medium text-neutral-11">
        Visibility
      </label>
      <Select value="public" onValueChange={noop} items={VISIBILITY}>
        <SelectTrigger id="select-visibility">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="public">Public</SelectItem>
          <SelectItem value="authenticated">Authenticated</SelectItem>
          <SelectItem value="admin">Admin only</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

/** With no value, SelectValue shows its placeholder. */
export function Placeholder() {
  return (
    <div className="max-w-xs">
      <Select onValueChange={noop} items={UNITS}>
        <SelectTrigger>
          <SelectValue placeholder="Choose units…" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="metric">Metric (km)</SelectItem>
          <SelectItem value="imperial">Imperial (mi)</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

/** Trigger scales — the same sm/md/lg vocabulary as Input and Button. */
export function Scales() {
  return (
    <div className="flex max-w-xs flex-col gap-3">
      {(['sm', 'md', 'lg'] as const).map((scale) => (
        <Select key={scale} value="metric" onValueChange={noop} items={UNITS}>
          <SelectTrigger scale={scale}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="metric">Metric (km)</SelectItem>
            <SelectItem value="imperial">Imperial (mi)</SelectItem>
          </SelectContent>
        </Select>
      ))}
    </div>
  );
}

/** Invalid and disabled states. */
export function States() {
  return (
    <div className="flex max-w-xs flex-col gap-3">
      <Select onValueChange={noop} items={UNITS}>
        <SelectTrigger invalid>
          <SelectValue placeholder="Required — pick one" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="metric">Metric (km)</SelectItem>
          <SelectItem value="imperial">Imperial (mi)</SelectItem>
        </SelectContent>
      </Select>
      <Select value="public" onValueChange={noop} items={VISIBILITY} disabled>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="public">Public</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

/** Grouped options, with a label per group. */
export function Grouped() {
  const items = { run: 'Run', trail: 'Trail run', ride: 'Ride', commute: 'Commute' };
  return (
    <div className="max-w-xs">
      <Select value="run" onValueChange={noop} items={items}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectGroupLabel>Running</SelectGroupLabel>
            <SelectItem value="run">Run</SelectItem>
            <SelectItem value="trail">Trail run</SelectItem>
          </SelectGroup>
          <SelectGroup>
            <SelectGroupLabel>Cycling</SelectGroupLabel>
            <SelectItem value="ride">Ride</SelectItem>
            <SelectItem value="commute">Commute</SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}
