// The font-family select, with an app-side seam: `onLoadFont` loads the face before `fontSans`.
// `@fontsource` CSS can only be imported by the app, so the commit waits for it.
import { Type } from 'lucide-react';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '../components/Select';
import { useTheme } from '../theme';
import type { FontSans } from '../theme/adapter';
import { SettingsCard } from './SettingsCard';

export interface FontOption {
  value: FontSans;
  label: string;
}

const DEFAULT_FONT_OPTIONS: ReadonlyArray<FontOption> = [
  { value: 'plex', label: 'IBM Plex Sans' },
  { value: 'system', label: 'System UI' },
  { value: 'inter', label: 'Inter' },
  { value: 'geist', label: 'Geist Sans' },
  { value: 'jetbrains-mono', label: 'JetBrains Mono' },
];

export interface TypographySectionProps {
  onLoadFont?: (font: FontSans) => Promise<void> | void;
  /** Narrow the offered faces. Defaults to all five. */
  options?: ReadonlyArray<FontOption>;
  showReset?: boolean;
  onReset?: () => void;
}

export function TypographySection({
  onLoadFont,
  options = DEFAULT_FONT_OPTIONS,
  showReset = false,
  onReset,
}: TypographySectionProps = {}) {
  const { fontSans, setFontSans } = useTheme();

  // Base UI reads the closed trigger's label from this map, since the listbox unmounts when closed.
  const items: Record<string, string> = Object.fromEntries(
    options.map((opt) => [opt.value, opt.label])
  );

  const handleChange = async (value: string) => {
    const id = value as FontSans;
    await onLoadFont?.(id);
    setFontSans(id);
  };

  return (
    <SettingsCard
      icon={Type}
      title="Typography"
      showReset={showReset}
      onReset={onReset}
      resetAriaLabel="Reset typography to default"
      resetTestId="typography-reset"
    >
      <div className="space-y-2">
        <label htmlFor="font-sans-select" className="block text-sm font-medium text-neutral-12">
          Font family
        </label>
        <Select
          value={fontSans}
          onValueChange={(value) => {
            void handleChange(value);
          }}
          items={items}
        >
          <SelectTrigger
            id="font-sans-select"
            data-testid="font-sans-select"
            aria-label="Font family"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-neutral-10">
          Non-system fonts are loaded on demand and persist with your preferences.
        </p>
      </div>
    </SettingsCard>
  );
}
