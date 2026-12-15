import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AlertTriangle, Palette } from 'lucide-react';
import { Combobox } from '../../src/components/Combobox';
import { NumberField } from '../../src/components/NumberField';
import { RadioGroup } from '../../src/components/RadioGroup';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../src/components/Select';
import { Switch } from '../../src/components/Switch';
import { Textarea } from '../../src/components/Textarea';
import { SettingRow, SettingsCard, SettingsPanel } from '../../src/settings';
import { installMatchMedia } from '../../src/test-setup';

const DESCRIPTION = 'Starts when a set is logged.';

const ZONES = ['UTC', 'Europe/Berlin'];
const identity = (zone: string) => zone;

function ZoneCombobox() {
  return (
    <Combobox
      label="Time zone"
      items={ZONES}
      value="UTC"
      onValueChange={() => {}}
      itemToString={identity}
      itemToKey={identity}
    />
  );
}

describe('SettingRow', () => {
  describe('names and describes the control it holds', () => {
    it('a Switch, which a click on the label toggles', async () => {
      const user = userEvent.setup();
      const onCheckedChange = vi.fn();
      render(
        <SettingRow label="Rest timer" description={DESCRIPTION}>
          <Switch onCheckedChange={onCheckedChange} />
        </SettingRow>
      );
      const control = screen.getByRole('switch', { name: 'Rest timer' });
      expect(control).toHaveAccessibleDescription(DESCRIPTION);
      await user.click(screen.getByText('Rest timer'));
      expect(onCheckedChange).toHaveBeenCalledTimes(1);
      expect(onCheckedChange.mock.calls[0]?.[0]).toBe(true);
    });

    it('a Switch whose description line ends in a control of its own, which it does not read out', async () => {
      const user = userEvent.setup();
      const onAside = vi.fn();
      render(
        <SettingRow
          label="Web"
          description={DESCRIPTION}
          aside={
            <button type="button" onClick={onAside}>
              2 tools
            </button>
          }
        >
          <Switch />
        </SettingRow>
      );
      expect(screen.getByRole('switch', { name: 'Web' })).toHaveAccessibleDescription(DESCRIPTION);
      const aside = screen.getByRole('button', { name: '2 tools' });
      // On the description's line, so it reads as the end of it.
      expect(aside.parentElement).toHaveTextContent(`${DESCRIPTION}2 tools`);
      await user.click(aside);
      expect(onAside).toHaveBeenCalledOnce();
    });

    it('a Select trigger, which a click on a non-native label focuses and does not open', async () => {
      const user = userEvent.setup();
      render(
        <SettingRow label="Week starts on" description={DESCRIPTION} nativeLabel={false}>
          <Select value="mon" items={{ mon: 'Monday', sun: 'Sunday' }}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="mon">Monday</SelectItem>
              <SelectItem value="sun">Sunday</SelectItem>
            </SelectContent>
          </Select>
        </SettingRow>
      );
      const trigger = screen.getByRole('combobox', { name: 'Week starts on' });
      expect(trigger).toHaveAccessibleDescription(DESCRIPTION);
      const label = screen.getByText('Week starts on');
      expect(label.tagName).toBe('DIV');
      await user.click(label);
      expect(trigger).toHaveFocus();
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });

    it('a Combobox trigger at md and up', () => {
      installMatchMedia(true);
      render(
        <SettingRow label="Time zone" description={DESCRIPTION} nativeLabel={false}>
          <ZoneCombobox />
        </SettingRow>
      );
      const trigger = screen.getByRole('combobox', { name: 'Time zone' });
      expect(trigger).toHaveAccessibleDescription(DESCRIPTION);
    });

    it('a Combobox trigger below md, which is this package’s own button', () => {
      render(
        <SettingRow label="Time zone" description={DESCRIPTION} nativeLabel={false}>
          <ZoneCombobox />
        </SettingRow>
      );
      const trigger = screen.getByRole('combobox', { name: 'Time zone' });
      expect(trigger).toHaveAccessibleDescription(DESCRIPTION);
    });

    it('a NumberField, leaving its buttons their own names', () => {
      render(
        <SettingRow label="Default rest" description={DESCRIPTION}>
          <NumberField value={90} />
        </SettingRow>
      );
      const input = screen.getByRole('textbox', { name: 'Default rest' });
      expect(input).toHaveAccessibleDescription(DESCRIPTION);
      expect(screen.getByRole('button', { name: 'Increase' })).toBeInTheDocument();
    });

    it('a Textarea, which a click on the label focuses', async () => {
      const user = userEvent.setup();
      render(
        <SettingRow label="Training intent" description={DESCRIPTION} layout="stacked">
          <Textarea rows={3} />
        </SettingRow>
      );
      const field = screen.getByRole('textbox', { name: 'Training intent' });
      expect(field.tagName).toBe('TEXTAREA');
      expect(field).toHaveAccessibleDescription(DESCRIPTION);
      await user.click(screen.getByText('Training intent'));
      expect(field).toHaveFocus();
    });

    it('a Textarea that names a line of its own, after the row’s description', () => {
      render(
        <SettingRow label="Training intent" description={DESCRIPTION} layout="stacked">
          <Textarea aria-describedby="count" />
          <p id="count">180/200</p>
        </SettingRow>
      );
      expect(screen.getByRole('textbox', { name: 'Training intent' })).toHaveAccessibleDescription(
        `180/200 ${DESCRIPTION}`
      );
    });

    it('a RadioGroup, whose items keep their own names', () => {
      render(
        <SettingRow label="Units" layout="stacked">
          <RadioGroup value="kg">
            <RadioGroup.Item value="kg">Kilograms</RadioGroup.Item>
            <RadioGroup.Item value="lb">Pounds</RadioGroup.Item>
          </RadioGroup>
        </SettingRow>
      );
      expect(screen.getByRole('radiogroup', { name: 'Units' })).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'Kilograms' })).toBeChecked();
      expect(screen.getByRole('radio', { name: 'Pounds' })).toBeInTheDocument();
    });
  });

  it('sets no description when there is none', () => {
    render(
      <SettingRow label="Rest timer">
        <Switch />
      </SettingRow>
    );
    expect(screen.getByRole('switch', { name: 'Rest timer' })).not.toHaveAttribute(
      'aria-describedby'
    );
  });

  it('keeps one row per setting apart: two rows do not relabel each other', () => {
    render(
      <>
        <SettingRow label="Rest timer">
          <Switch />
        </SettingRow>
        <SettingRow label="Keep screen on">
          <Switch defaultChecked />
        </SettingRow>
      </>
    );
    expect(screen.getByRole('switch', { name: 'Rest timer' })).not.toBeChecked();
    expect(screen.getByRole('switch', { name: 'Keep screen on' })).toBeChecked();
  });

  it('inline wraps below sm instead of squeezing the label, and is one line from sm', () => {
    const { container } = render(
      <SettingRow label="Time zone">
        <span>control</span>
      </SettingRow>
    );
    const row = container.firstElementChild;
    expect(row).toHaveClass('flex-wrap', 'justify-between', 'sm:flex-nowrap');
    expect(row?.firstElementChild).toHaveClass('min-w-48', 'flex-1', 'sm:min-w-0');
    expect(screen.getByText('control').parentElement).toHaveClass('shrink-0', 'max-w-full');
  });

  it('stacked puts the label above the control at every width', () => {
    const { container } = render(
      <SettingRow label="Colour" layout="stacked" className="pt-6">
        <span>control</span>
      </SettingRow>
    );
    const row = container.firstElementChild;
    expect(row).toHaveClass('flex-col', 'pt-6');
    expect(row).not.toHaveClass('flex-wrap');
    expect(row?.firstElementChild).not.toHaveClass('min-w-48');
  });
});

describe('SettingsPanel', () => {
  it('is a subtle card whose rows are divided', () => {
    const { container } = render(
      <SettingsPanel>
        <SettingRow label="Rest timer">
          <Switch />
        </SettingRow>
        <SettingRow label="Keep screen on">
          <Switch />
        </SettingRow>
      </SettingsPanel>
    );
    const card = container.firstElementChild;
    expect(card).toHaveClass('bg-surface-chrome', 'rounded-surface');
    expect(card?.children).toHaveLength(1);
    expect(card?.firstElementChild).toHaveClass('divide-y', 'divide-border-structural');
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('heads itself with an h3, a description and an action', () => {
    render(
      <SettingsPanel
        title="Training"
        description="Applies to every workout."
        action={<button type="button">Reset</button>}
      >
        <p>Rows</p>
      </SettingsPanel>
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Training' })).toHaveClass('text-base');
    expect(screen.getByText('Applies to every workout.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument();
  });

  it('follows headingLevel, and takes free-form content undivided', () => {
    const { container } = render(
      <SettingsPanel title="Theme" headingLevel={4} divided={false} className="mt-4">
        <p>Body</p>
      </SettingsPanel>
    );
    expect(screen.getByRole('heading', { level: 4, name: 'Theme' })).toBeInTheDocument();
    expect(container.firstElementChild).toHaveClass('mt-4');
    expect(screen.getByText('Body').parentElement).not.toHaveClass('divide-y');
  });

  it('heads itself with a description alone, or an icon alone', () => {
    const { container, rerender } = render(
      <SettingsPanel description="Saved to this device only.">
        <p>Rows</p>
      </SettingsPanel>
    );
    expect(screen.getByText('Saved to this device only.')).not.toHaveClass('mt-0.5');
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();

    rerender(
      <SettingsPanel icon={Palette}>
        <p>Rows</p>
      </SettingsPanel>
    );
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('keeps the title one size whether or not an icon sits beside it', () => {
    const { rerender } = render(
      <SettingsPanel title="Color" icon={Palette}>
        <p>Rows</p>
      </SettingsPanel>
    );
    expect(screen.getByRole('heading', { name: 'Color' })).toHaveClass('text-base');
    expect(screen.getByRole('heading', { name: 'Color' })).not.toHaveClass('text-lg');
    rerender(
      <SettingsPanel title="Color">
        <p>Rows</p>
      </SettingsPanel>
    );
    expect(screen.getByRole('heading', { name: 'Color' })).toHaveClass('text-base');
  });

  it('marks a destructive panel on its edge and its icon tile', () => {
    const { container, rerender } = render(
      <SettingsPanel title="Delete history" icon={AlertTriangle} tone="destructive">
        <p>Rows</p>
      </SettingsPanel>
    );
    const card = container.firstElementChild;
    expect(card).toHaveClass('border-destructive-6');
    expect(card).not.toHaveClass('border-border-structural');
    expect(container.querySelector('svg')?.parentElement).toHaveClass(
      'bg-destructive-3',
      'text-destructive-11'
    );

    rerender(
      <SettingsPanel title="Delete history" icon={AlertTriangle}>
        <p>Rows</p>
      </SettingsPanel>
    );
    expect(card).toHaveClass('border-border-structural');
    expect(container.querySelector('svg')?.parentElement).toHaveClass('bg-primary-3');
  });
});

describe('SettingsCard', () => {
  it('is a SettingsPanel with an icon, a title and a reset Button', async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();
    const { container } = render(
      <SettingsCard
        icon={Palette}
        title="Color"
        showReset
        onReset={onReset}
        resetAriaLabel="Reset color to default"
        resetTestId="reset-color"
      >
        <p>Body</p>
      </SettingsCard>
    );
    expect(container.firstElementChild).toHaveClass('bg-surface-chrome');
    expect(screen.getByRole('heading', { level: 3, name: 'Color' })).toHaveClass('text-base');
    expect(screen.getByText('Body').parentElement).not.toHaveClass('divide-y');
    const reset = within(container).getByRole('button', { name: 'Reset color to default' });
    expect(reset).toHaveAttribute('data-testid', 'reset-color');
    expect(reset).toHaveTextContent('Reset');
    // A `Button`: the one focus ring, offset, and a glyph screen readers skip.
    expect(reset).toHaveClass('focus-visible:ring-offset-2');
    expect(reset.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    await user.click(reset);
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('heads an untitled panel of divided rows with a description and the reset', () => {
    render(
      <SettingsCard description="Saved to this device only." showReset onReset={() => {}} divided>
        <SettingRow label="Theme">
          <Switch />
        </SettingRow>
      </SettingsCard>
    );
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(screen.getByText('Saved to this device only.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Theme' }).closest('.divide-y')).not.toBeNull();
  });

  it('draws no reset without a handler', () => {
    render(
      <SettingsCard title="Shape" showReset>
        <p>Body</p>
      </SettingsCard>
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
