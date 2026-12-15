import { Checkbox } from '@workers/react-ui';

// Checkbox is the control only — it renders no label. The DS's own usage
// (the settings ThemePreview) pairs it with a sibling <label htmlFor>, which is
// what these previews do. `checked` without `onCheckedChange` is a static
// render, which is exactly what a screenshot wants.

/** The canonical use: control plus its own label. */
export function Default() {
  return (
    <div className="inline-flex items-center gap-2">
      <Checkbox id="cb-default" defaultChecked />
      <label htmlFor="cb-default" className="text-sm text-neutral-12">
        Email me a weekly summary
      </label>
    </div>
  );
}

/** The primary state axis: unchecked, checked, indeterminate. */
export function CheckedStates() {
  return (
    <div className="flex flex-col gap-3">
      <div className="inline-flex items-center gap-2">
        <Checkbox id="cb-off" />
        <label htmlFor="cb-off" className="text-sm text-neutral-12">
          Unchecked
        </label>
      </div>
      <div className="inline-flex items-center gap-2">
        <Checkbox id="cb-on" defaultChecked />
        <label htmlFor="cb-on" className="text-sm text-neutral-12">
          Checked
        </label>
      </div>
      <div className="inline-flex items-center gap-2">
        <Checkbox id="cb-mixed" indeterminate />
        <label htmlFor="cb-mixed" className="text-sm text-neutral-12">
          Indeterminate — some children selected
        </label>
      </div>
    </div>
  );
}

/** Size presets. */
export function Sizes() {
  return (
    <div className="flex items-center gap-6">
      <div className="inline-flex items-center gap-2">
        <Checkbox id="cb-sm" size="sm" defaultChecked />
        <label htmlFor="cb-sm" className="text-sm text-neutral-12">
          Small
        </label>
      </div>
      <div className="inline-flex items-center gap-2">
        <Checkbox id="cb-md" size="md" defaultChecked />
        <label htmlFor="cb-md" className="text-sm text-neutral-12">
          Medium
        </label>
      </div>
      <div className="inline-flex items-center gap-2">
        <Checkbox id="cb-lg" size="lg" defaultChecked />
        <label htmlFor="cb-lg" className="text-sm text-neutral-12">
          Large
        </label>
      </div>
    </div>
  );
}

/** A realistic group, including the disabled state. */
export function Group() {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-xs font-medium text-neutral-11">Notify me about</legend>
      <div className="inline-flex items-center gap-2">
        <Checkbox id="cb-g1" defaultChecked />
        <label htmlFor="cb-g1" className="text-sm text-neutral-12">
          New coaching reports
        </label>
      </div>
      <div className="inline-flex items-center gap-2">
        <Checkbox id="cb-g2" />
        <label htmlFor="cb-g2" className="text-sm text-neutral-12">
          Weekly training load
        </label>
      </div>
      <div className="inline-flex items-center gap-2">
        <Checkbox id="cb-g3" defaultChecked disabled />
        <label htmlFor="cb-g3" className="text-sm text-neutral-11">
          Security alerts — always on
        </label>
      </div>
    </fieldset>
  );
}
