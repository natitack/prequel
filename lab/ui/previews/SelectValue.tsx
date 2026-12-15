import {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workers/react-ui';

// SelectValue renders only inside a Select: it shows the selected label, or its placeholder.
// `items` maps each value to its label and must be referentially stable: a new identity each
// render loops Base UI's layout effect into a max-depth error.
const ACTIVITIES = { run: 'Run', trail: 'Trail run', ride: 'Ride', commute: 'Commute' };
const noop = () => {};

/** SelectValue in its only valid position: inside a Select. */
export function InSelect() {
  return (
    <div className="max-w-xs">
      <label
        htmlFor="select-select-value"
        className="mb-1 block text-xs font-medium text-neutral-11"
      >
        Activity type
      </label>
      <Select value="run" onValueChange={noop} items={ACTIVITIES}>
        <SelectTrigger id="select-select-value">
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
