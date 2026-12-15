import { useState } from 'react';
import {
  SettingRow,
  SettingsPanel,
  TimeZoneSetting,
  listTimeZones,
  timeZoneToAdopt,
} from '@workers/react-ui/settings';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'single', minHeight: 520 };

/** A searchable picker over every zone the browser knows; the device's zone is marked. */
export function Default() {
  const [zone, setZone] = useState('Europe/Berlin');
  return (
    <SettingsPanel className="w-full max-w-md">
      <SettingRow
        label="Time zone"
        description="Decides which day a session belongs to."
        nativeLabel={false}
      >
        <TimeZoneSetting
          value={zone}
          onValueChange={setZone}
          detected="America/New_York"
          className="w-52"
        />
      </SettingRow>
    </SettingsPanel>
  );
}

/** A long zone name exercising the trigger's capped width, with no `className` to mask it. */
export function LongZone() {
  const [zone, setZone] = useState('America/Argentina/ComodRivadavia');
  return (
    <SettingsPanel className="w-full max-w-md">
      <SettingRow
        label="Time zone"
        description="Decides which day a session belongs to."
        nativeLabel={false}
      >
        <TimeZoneSetting value={zone} onValueChange={setZone} detected="America/New_York" />
      </SettingRow>
    </SettingsPanel>
  );
}

const STORED = { timeZone: 'UTC', timeZoneSource: 'auto' } as const;
const DETECTED = 'Asia/Tokyo';

/** `timeZoneToAdopt` is the rule an app saves: the detected zone, while the setting is `auto`. */
export function Adoption() {
  const adopt = timeZoneToAdopt(STORED, DETECTED);
  return (
    <p className="max-w-md text-sm text-neutral-11">
      Stored {STORED.timeZone} ({STORED.timeZoneSource}), device {DETECTED}:{' '}
      <span className="text-neutral-12">
        {adopt === null ? 'nothing to write' : `write ${adopt}`}
      </span>
      . This browser lists <span className="tabular-nums">{listTimeZones().length}</span> zones.
    </p>
  );
}
