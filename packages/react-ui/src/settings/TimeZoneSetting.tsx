// The IANA time zone picker: a `Combobox` with search over every zone the browser knows.
// Controlled by the app. `detected` only marks a zone; `timeZoneToAdopt` decides when to write it.
import { useMemo } from 'react';
import { cn } from '../lib/cn';
import { Combobox } from '../components/Combobox';
import type { SelectSize } from '../components/Select';

// Without `Intl.supportedValuesOf` the list is short, but the current and detected zones are kept.
const TIME_ZONE_FALLBACK = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Tokyo',
  'Asia/Kolkata',
  'Australia/Sydney',
];

export function listTimeZones(): string[] {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return TIME_ZONE_FALLBACK;
  }
}

const TIME_ZONES = listTimeZones();

// Shown and searched with spaces, so "new york" finds `America/New_York`.
const zoneLabel = (zone: string) => zone.replaceAll('_', ' ');
const zoneKey = (zone: string) => zone;

// Adopts the detected zone only while the setting is `auto`. After a manual pick it never does:
// opening the app while travelling would otherwise move every recorded day into the new zone.
export function timeZoneToAdopt(
  setting: { timeZone: string; timeZoneSource: 'auto' | 'manual' },
  detected: string
): string | null {
  if (setting.timeZoneSource !== 'auto') return null;
  return detected === setting.timeZone ? null : detected;
}

export interface TimeZoneSettingProps {
  value: string;
  onValueChange: (timeZone: string) => void;
  label?: string;
  detected?: string;
  disabled?: boolean;
  scale?: SelectSize;
  align?: 'start' | 'end';
  className?: string;
}

export function TimeZoneSetting({
  value,
  onValueChange,
  label = 'Time zone',
  detected,
  disabled,
  scale = 'sm',
  align = 'end',
  className,
}: TimeZoneSettingProps) {
  // A stored or detected zone this browser does not list is still offered.
  const items = useMemo(() => {
    const extra = [value, detected].filter(
      (zone): zone is string => zone !== undefined && !TIME_ZONES.includes(zone)
    );
    return extra.length === 0 ? TIME_ZONES : [...new Set(extra), ...TIME_ZONES];
  }, [value, detected]);

  return (
    <Combobox
      label={label}
      items={items}
      value={value}
      onValueChange={(zone) => {
        if (zone !== null) onValueChange(zone);
      }}
      itemToString={zoneLabel}
      itemToKey={zoneKey}
      renderItem={(zone) => (
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate">{zoneLabel(zone)}</span>
          {zone === detected && (
            <span className="shrink-0 text-xs text-neutral-11">This device</span>
          )}
        </span>
      )}
      searchPlaceholder="Search zones…"
      emptyMessage="No such zone"
      disabled={disabled}
      scale={scale}
      align={align}
      triggerClassName={cn('w-full max-w-72', className)}
    />
  );
}
