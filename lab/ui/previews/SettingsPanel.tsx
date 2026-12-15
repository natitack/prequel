import { useState } from 'react';
import TriangleAlert from 'lucide-react/dist/esm/icons/triangle-alert.mjs';
import { Button, Input, Switch } from '@workers/react-ui';
import { SettingRow, SettingsPanel } from '@workers/react-ui/settings';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'column' };

function Rows() {
  const [timer, setTimer] = useState(true);
  const [sound, setSound] = useState(false);
  return (
    <>
      <SettingRow label="Rest timer" description="Starts when a set is logged.">
        <Switch checked={timer} onCheckedChange={setTimer} />
      </SettingRow>
      <SettingRow label="Sound">
        <Switch checked={sound} onCheckedChange={setSound} />
      </SettingRow>
    </>
  );
}

/** Rows in a subtle card, divided by a rule. Under a section heading it needs no title. */
export function Default() {
  return (
    <SettingsPanel className="w-full max-w-md">
      <Rows />
    </SettingsPanel>
  );
}

/** A title, a line under it and an action, for a page that holds several panels. */
export function WithHeader() {
  return (
    <SettingsPanel
      title="Training"
      description="Applies to every workout."
      action={
        <Button size="sm" variant="ghost" color="neutral">
          Reset
        </Button>
      }
      className="w-full max-w-md"
    >
      <Rows />
    </SettingsPanel>
  );
}

/** A description alone, for a panel under a section heading that still has a line to say. */
export function DescriptionOnly() {
  return (
    <SettingsPanel
      description="Drives the dashboard, stats and AI coaching alike."
      className="w-full max-w-md"
    >
      <Rows />
    </SettingsPanel>
  );
}

/** `tone="destructive"`: the edge and icon tile take the destructive scale. */
export function Destructive() {
  return (
    <SettingsPanel
      title="Delete history"
      description="Leave the dates blank to delete everything. You will see the exact count before anything is removed."
      icon={TriangleAlert}
      tone="destructive"
      divided={false}
      className="w-full max-w-md"
    >
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor="preview-delete-from" className="text-xs text-neutral-11">
            From
          </label>
          <Input id="preview-delete-from" type="date" className="mt-1" />
        </div>
        <Button size="sm" variant="outline" color="neutral">
          Check
        </Button>
      </div>
    </SettingsPanel>
  );
}

/** `divided={false}` for content that is not rows. */
export function FreeForm() {
  return (
    <SettingsPanel title="Account" divided={false} className="w-full max-w-md">
      <div className="flex items-center justify-between gap-4">
        <span className="min-w-0 truncate text-sm text-neutral-12">sam@example.com</span>
        <Button variant="outline" size="sm">
          Sign out
        </Button>
      </div>
    </SettingsPanel>
  );
}
