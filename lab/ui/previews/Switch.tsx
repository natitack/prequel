import { Switch } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'column',
};

// Like Checkbox, Switch is the control only — pair it with a sibling
// <label htmlFor>. Use a Switch for a setting that takes effect immediately;
// use a Checkbox for a value submitted with a form.

/** The canonical use: an immediate-effect setting. */
export function Default() {
  return (
    <div className="inline-flex items-center gap-2.5">
      <Switch id="sw-default" defaultChecked />
      <label htmlFor="sw-default" className="text-sm text-neutral-12">
        Follow system theme
      </label>
    </div>
  );
}

/** The primary state axis: off, on, and both disabled. */
export function States() {
  return (
    <div className="flex flex-col gap-3">
      <div className="inline-flex items-center gap-2.5">
        <Switch id="sw-off" />
        <label htmlFor="sw-off" className="text-sm text-neutral-12">
          Off
        </label>
      </div>
      <div className="inline-flex items-center gap-2.5">
        <Switch id="sw-on" defaultChecked />
        <label htmlFor="sw-on" className="text-sm text-neutral-12">
          On
        </label>
      </div>
      <div className="inline-flex items-center gap-2.5">
        <Switch id="sw-off-dis" disabled />
        <label htmlFor="sw-off-dis" className="text-sm text-neutral-11">
          Off, disabled
        </label>
      </div>
      <div className="inline-flex items-center gap-2.5">
        <Switch id="sw-on-dis" defaultChecked disabled />
        <label htmlFor="sw-on-dis" className="text-sm text-neutral-11">
          On, disabled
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
        <Switch id="sw-sm" size="sm" defaultChecked />
        <label htmlFor="sw-sm" className="text-sm text-neutral-12">
          Small
        </label>
      </div>
      <div className="inline-flex items-center gap-2">
        <Switch id="sw-md" size="md" defaultChecked />
        <label htmlFor="sw-md" className="text-sm text-neutral-12">
          Medium
        </label>
      </div>
      <div className="inline-flex items-center gap-2">
        <Switch id="sw-lg" size="lg" defaultChecked />
        <label htmlFor="sw-lg" className="text-sm text-neutral-12">
          Large
        </label>
      </div>
    </div>
  );
}

/** A realistic settings list, label-left / control-right. */
export function SettingsList() {
  return (
    <div className="flex max-w-sm flex-col gap-4">
      {[
        { id: 'sw-l1', label: 'Reduce motion', on: false },
        { id: 'sw-l2', label: 'Compact density', on: true },
        { id: 'sw-l3', label: 'Sync across devices', on: true },
      ].map((row) => (
        <div key={row.id} className="flex items-center justify-between gap-4">
          <label htmlFor={row.id} className="text-sm text-neutral-12">
            {row.label}
          </label>
          <Switch id={row.id} defaultChecked={row.on} />
        </div>
      ))}
    </div>
  );
}
