// The light / dark / system picker as a bare field: each product places it in its own container.
// The group is named "Theme". Each option has an `ariaLabel`, so an icon-only segment is named.
import { Monitor, Moon, Sun } from 'lucide-react';
import {
  SegmentedControl,
  type SegmentedOption,
  type SegmentedSize,
} from '../components/SegmentedControl';
import { useTheme } from '../theme';
import type { ThemeMode } from '../theme/types';

const MODE_OPTIONS: ReadonlyArray<SegmentedOption<ThemeMode> & { description: string }> = [
  {
    value: 'system',
    label: 'System',
    ariaLabel: 'System',
    icon: Monitor,
    description: 'Match your device settings',
  },
  {
    value: 'light',
    label: 'Light',
    ariaLabel: 'Light',
    icon: Sun,
    description: 'Always use light mode',
  },
  {
    value: 'dark',
    label: 'Dark',
    ariaLabel: 'Dark',
    icon: Moon,
    description: 'Always use dark mode',
  },
];

export interface ThemeModeControlProps {
  ariaLabel?: string;
  size?: SegmentedSize;
  /** Icons only, with each option's `ariaLabel`, for tight chrome such as an app header. */
  iconOnly?: boolean;
  /** Show each option's description as a native tooltip. Default false: it restates the label. */
  showDescriptions?: boolean;
  fullWidth?: boolean;
  className?: string;
}

export function ThemeModeControl({
  ariaLabel = 'Theme',
  size = 'md',
  iconOnly = false,
  showDescriptions = false,
  fullWidth = false,
  className,
}: ThemeModeControlProps = {}) {
  const { mode, setMode } = useTheme();

  const options: SegmentedOption<ThemeMode>[] = MODE_OPTIONS.map((opt) => ({
    value: opt.value,
    // `''`, not an omitted key: the `ariaLabel` names an icon-only segment either way.
    label: iconOnly ? '' : opt.label,
    ariaLabel: opt.ariaLabel,
    icon: opt.icon,
    title: showDescriptions ? opt.description : undefined,
  }));

  return (
    <SegmentedControl
      ariaLabel={ariaLabel}
      options={options}
      value={mode}
      onChange={setMode}
      size={size}
      fullWidth={fullWidth}
      className={className}
    />
  );
}
