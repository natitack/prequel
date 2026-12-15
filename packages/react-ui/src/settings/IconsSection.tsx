// The `iconSet` union has one value and no other sets are planned, so the select is disabled
// rather than offering options that do not exist.
// Widening it means enabling the select and adding a `SelectItem` and an `items` entry, since
// Base UI resolves the closed trigger's label from that map.
import { Shapes } from 'lucide-react';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '../components/Select';
import { useTheme } from '../theme';
import { SettingsCard } from './SettingsCard';

export interface IconsSectionProps {
  showReset?: boolean;
  onReset?: () => void;
}

export function IconsSection({ showReset = false, onReset }: IconsSectionProps = {}) {
  const { iconSet } = useTheme();

  return (
    <SettingsCard
      icon={Shapes}
      title="Icons"
      showReset={showReset}
      onReset={onReset}
      resetAriaLabel="Reset icons to default"
      resetTestId="icons-reset"
    >
      <div className="space-y-2">
        <label htmlFor="icon-set-select" className="block text-sm font-medium text-neutral-12">
          Icon set
        </label>
        <Select value={iconSet} disabled items={{ lucide: 'Lucide' }}>
          <SelectTrigger
            id="icon-set-select"
            data-testid="icon-set-select"
            aria-label="Icon set"
            aria-readonly
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="lucide">Lucide</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-neutral-10">
          Lucide ships today. Additional icon sets are not currently planned.
        </p>
      </div>
    </SettingsCard>
  );
}
