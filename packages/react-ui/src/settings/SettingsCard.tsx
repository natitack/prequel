// A `SettingsPanel` with the one reset control, so the reset spelling is the same everywhere.
import type { ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '../components/Button';
import { SettingsPanel, type SettingsPanelProps } from './SettingsPanel';

export interface SettingsCardProps extends Omit<SettingsPanelProps, 'action' | 'divided'> {
  showReset?: boolean;
  /** Invoked when reset is pressed. The button only renders when both are set. */
  onReset?: () => void;
  resetAriaLabel?: string;
  resetTestId?: string;
  /** Rule between the children. Default false: a section's body is free-form. */
  divided?: boolean;
  children: ReactNode;
}

export function SettingsCard({
  showReset = false,
  onReset,
  resetAriaLabel,
  resetTestId,
  divided = false,
  children,
  ...panel
}: SettingsCardProps) {
  return (
    <SettingsPanel
      {...panel}
      divided={divided}
      action={
        showReset && onReset ? (
          <Button
            variant="ghost"
            color="neutral"
            size="sm"
            leftIcon={RotateCcw}
            onClick={onReset}
            data-testid={resetTestId}
            aria-label={resetAriaLabel}
          >
            Reset
          </Button>
        ) : undefined
      }
    >
      {children}
    </SettingsPanel>
  );
}
