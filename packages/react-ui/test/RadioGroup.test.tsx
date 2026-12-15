import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RadioGroup } from '../src/components/RadioGroup';

function Days({ onValueChange }: { onValueChange?: (value: string) => void }) {
  const [value, setValue] = useState('mon');
  return (
    <>
      <button type="button">Before</button>
      <RadioGroup
        aria-label="Week starts on"
        value={value}
        onValueChange={(next) => {
          setValue(next);
          onValueChange?.(next);
        }}
      >
        <RadioGroup.Item value="sat">Saturday</RadioGroup.Item>
        <RadioGroup.Item value="sun" description="As printed calendars do.">
          Sunday
        </RadioGroup.Item>
        <RadioGroup.Item value="mon">Monday</RadioGroup.Item>
        <RadioGroup.Item value="never" disabled>
          Never
        </RadioGroup.Item>
      </RadioGroup>
    </>
  );
}

const COLOURS = ['red', 'green', 'blue'] as const;

function Colours() {
  const [value, setValue] = useState<(typeof COLOURS)[number]>('green');
  return (
    <RadioGroup aria-label="Colour" orientation="horizontal" value={value} onValueChange={setValue}>
      {COLOURS.map((colour) => (
        <RadioGroup.Swatch
          key={colour}
          value={colour}
          label={colour}
          style={{ backgroundColor: colour }}
          className="border border-border-structural"
        />
      ))}
    </RadioGroup>
  );
}

describe('RadioGroup', () => {
  it('is a named group of radios, each named by its own label', () => {
    render(<Days />);
    expect(screen.getByRole('radiogroup', { name: 'Week starts on' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Monday' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Saturday' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Sunday' })).toHaveAccessibleDescription(
      'As printed calendars do.'
    );
  });

  it('selects on a click anywhere on the row', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Days onValueChange={onValueChange} />);
    await user.click(screen.getByText('Sunday'));
    expect(onValueChange).toHaveBeenCalledWith('sun');
    expect(screen.getByRole('radio', { name: 'Sunday' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Monday' })).not.toBeChecked();
  });

  it('is one Tab stop, entered at the checked item', async () => {
    const user = userEvent.setup();
    render(<Days />);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Before' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('radio', { name: 'Monday' })).toHaveFocus();
    await user.tab();
    expect(document.body).toHaveFocus();
  });

  it('moves and selects with the arrow keys, past a disabled item', async () => {
    const user = userEvent.setup();
    render(<Days />);
    await user.tab();
    await user.tab();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('radio', { name: 'Sunday' })).toHaveFocus();
    expect(screen.getByRole('radio', { name: 'Sunday' })).toBeChecked();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(screen.getByRole('radio', { name: 'Saturday' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Never' })).not.toBeChecked();
  });

  it('does not select a disabled item', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Days onValueChange={onValueChange} />);
    await user.click(screen.getByText('Never'));
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('gives the row the 44px floor and the radio the focus ring', () => {
    render(<Days />);
    const radio = screen.getByRole('radio', { name: 'Monday' });
    expect(radio.closest('label')).toHaveClass('min-h-11', 'md:min-h-8');
    expect(radio).toHaveClass(
      'data-[checked]:bg-primary-9',
      'focus-visible:ring-2',
      'focus-visible:ring-offset-2',
      'focus-visible:ring-primary-8'
    );
  });

  describe('Swatch', () => {
    it('is a radio named by its label and painted by the caller', () => {
      render(<Colours />);
      const green = screen.getByRole('radio', { name: 'green' });
      expect(green).toBeChecked();
      expect(green).toHaveAttribute('data-checked');
      const disc = green.firstElementChild;
      expect(disc).toHaveStyle({ backgroundColor: 'green' });
      expect(disc).toHaveClass('group-data-[checked]/swatch:ring-2', 'border');
    });

    it('is a 44px target with the focus ring', () => {
      render(<Colours />);
      expect(screen.getByRole('radio', { name: 'red' })).toHaveClass(
        'min-h-11',
        'min-w-11',
        'focus-visible:ring-2',
        'focus-visible:ring-primary-8'
      );
    });

    it('selects on click and with the arrow keys, as one Tab stop', async () => {
      const user = userEvent.setup();
      render(<Colours />);
      await user.click(screen.getByRole('radio', { name: 'red' }));
      expect(screen.getByRole('radio', { name: 'red' })).toBeChecked();
      await user.keyboard('{ArrowRight}');
      expect(screen.getByRole('radio', { name: 'green' })).toBeChecked();
      expect(screen.getByRole('radio', { name: 'green' })).toHaveFocus();
      await user.tab();
      expect(document.body).toHaveFocus();
    });

    it('lays the group out in a wrapping row', () => {
      render(<Colours />);
      expect(screen.getByRole('radiogroup')).toHaveClass('flex-row', 'flex-wrap');
    });
  });
});
