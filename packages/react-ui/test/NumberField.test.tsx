import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NumberField, type NumberFieldProps } from '../src/components/NumberField';

function Controlled(props: Partial<NumberFieldProps> & { initial?: number | null }) {
  const { initial = 5, onValueChange, ...rest } = props;
  const [value, setValue] = useState<number | null>(initial);
  return (
    <NumberField
      aria-label="Rest seconds"
      value={value}
      onValueChange={(next) => {
        setValue(next);
        onValueChange?.(next);
      }}
      {...rest}
    />
  );
}

/** Bound to a saved value that only a commit changes, as a settings row is. */
function Saved(props: Partial<NumberFieldProps> & { initial?: number }) {
  const { initial = 2.5, onValueCommitted, ...rest } = props;
  const [saved, setSaved] = useState<number | null>(initial);
  return (
    <>
      <NumberField
        aria-label="Increment"
        value={saved}
        min={0.5}
        step={2.5}
        onValueCommitted={(next) => {
          setSaved(next);
          onValueCommitted?.(next);
        }}
        {...rest}
      />
      <button type="button">After</button>
    </>
  );
}

describe('NumberField drafts', () => {
  it('puts the saved value back when the field is left empty, and commits nothing', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const onValueCommitted = vi.fn();
    render(<Saved onValueChange={onValueChange} onValueCommitted={onValueCommitted} />);
    const input = screen.getByRole('textbox');
    await user.clear(input);
    expect(input).toHaveValue('');
    await user.tab();
    expect(input).toHaveValue('2.5');
    expect(onValueChange).not.toHaveBeenCalledWith(null);
    expect(onValueCommitted).not.toHaveBeenCalled();
  });

  it('puts the saved value back over text that is not a number', async () => {
    const user = userEvent.setup();
    const onValueCommitted = vi.fn();
    render(<Saved onValueCommitted={onValueCommitted} />);
    const input = screen.getByRole('textbox');
    await user.clear(input);
    await user.type(input, '.');
    expect(input).toHaveValue('.');
    await user.tab();
    expect(input).toHaveValue('2.5');
    expect(onValueCommitted).not.toHaveBeenCalled();
  });

  it('commits a value below min as min, and shows it', async () => {
    const user = userEvent.setup();
    const onValueCommitted = vi.fn();
    render(<Saved onValueCommitted={onValueCommitted} />);
    const input = screen.getByRole('textbox');
    await user.clear(input);
    await user.type(input, '0.2');
    await user.tab();
    expect(onValueCommitted).toHaveBeenLastCalledWith(0.5);
    expect(input).toHaveValue('0.5');
  });

  it('commits a value above max as max', async () => {
    const user = userEvent.setup();
    const onValueCommitted = vi.fn();
    render(<Saved max={10} onValueCommitted={onValueCommitted} />);
    const input = screen.getByRole('textbox');
    await user.clear(input);
    await user.type(input, '40');
    await user.tab();
    expect(onValueCommitted).toHaveBeenLastCalledWith(10);
    expect(input).toHaveValue('10');
  });

  /** The field stays mounted, so focus goes where the user sent it. */
  it('lets Tab leave a cleared field for the next control', async () => {
    const user = userEvent.setup();
    render(<Saved />);
    const input = screen.getByRole('textbox');
    await user.clear(input);
    await user.tab();
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();
    expect(screen.getByRole('textbox')).toBe(input);
  });

  it('steps from the saved value when a button is pressed straight after clearing', async () => {
    const user = userEvent.setup();
    const onValueCommitted = vi.fn();
    render(<Saved onValueCommitted={onValueCommitted} />);
    const input = screen.getByRole('textbox');
    const increase = screen.getByRole('button', { name: 'Increase Increment' });
    await user.clear(input);
    await user.click(increase);
    expect(onValueCommitted).toHaveBeenLastCalledWith(5);
    expect(input).toHaveValue('5');
    expect(screen.getByRole('button', { name: 'Increase Increment' })).toBe(increase);
    expect(document.activeElement).not.toBe(document.body);
  });

  it('reports an empty field as null with allowEmpty', async () => {
    const user = userEvent.setup();
    const onValueCommitted = vi.fn();
    render(<Saved allowEmpty onValueCommitted={onValueCommitted} />);
    const input = screen.getByRole('textbox');
    await user.clear(input);
    await user.tab();
    expect(onValueCommitted).toHaveBeenLastCalledWith(null);
    expect(input).toHaveValue('');
  });
});

describe('NumberField', () => {
  it('names the input and both buttons', () => {
    render(<Controlled />);
    expect(screen.getByRole('textbox', { name: 'Rest seconds' })).toHaveValue('5');
    expect(screen.getByRole('button', { name: 'Decrease Rest seconds' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Increase Rest seconds' })).toBeInTheDocument();
  });

  it('steps with the buttons by step, and commits', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const onValueCommitted = vi.fn();
    render(
      <Controlled step={5} onValueChange={onValueChange} onValueCommitted={onValueCommitted} />
    );
    await user.click(screen.getByRole('button', { name: 'Increase Rest seconds' }));
    expect(onValueChange).toHaveBeenLastCalledWith(10);
    expect(onValueCommitted).toHaveBeenLastCalledWith(10);
    await user.click(screen.getByRole('button', { name: 'Decrease Rest seconds' }));
    expect(screen.getByRole('textbox')).toHaveValue('5');
  });

  it('steps with the arrow keys', async () => {
    const user = userEvent.setup();
    render(<Controlled />);
    const input = screen.getByRole('textbox');
    await user.click(input);
    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowDown}');
    expect(input).toHaveValue('6');
  });

  it('accepts typing and commits it on blur', async () => {
    const user = userEvent.setup();
    const onValueCommitted = vi.fn();
    render(<Controlled onValueCommitted={onValueCommitted} />);
    const input = screen.getByRole('textbox');
    await user.clear(input);
    await user.type(input, '42');
    await user.tab();
    expect(input).toHaveValue('42');
    expect(onValueCommitted).toHaveBeenLastCalledWith(42);
  });

  it('holds the bounds', async () => {
    const user = userEvent.setup();
    render(<Controlled initial={0} min={0} max={1} />);
    const decrease = screen.getByRole('button', { name: 'Decrease Rest seconds' });
    const increase = screen.getByRole('button', { name: 'Increase Rest seconds' });
    expect(decrease).toBeDisabled();
    await user.click(increase);
    expect(screen.getByRole('textbox')).toHaveValue('1');
    expect(increase).toBeDisabled();
  });

  it('formats the value', () => {
    render(<Controlled initial={0.5} format={{ style: 'percent' }} />);
    expect(screen.getByRole('textbox')).toHaveValue('50%');
  });

  it('disables every part', () => {
    render(<Controlled disabled />);
    expect(screen.getByRole('textbox')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Increase Rest seconds' })).toBeDisabled();
  });

  it('gives the buttons the 44px floor and the input tabular figures', () => {
    render(<Controlled size="sm" className="w-full" />);
    expect(screen.getByRole('button', { name: 'Increase Rest seconds' })).toHaveClass(
      'min-h-11',
      'min-w-11',
      'md:min-h-8'
    );
    expect(screen.getByRole('textbox')).toHaveClass('tabular-nums', 'text-base');
    expect(screen.getByRole('group')).toHaveClass('rounded-control', 'w-full');
  });

  it('names the buttons plainly when the label comes from elsewhere', () => {
    render(
      <>
        <label htmlFor="reps">Reps</label>
        <NumberField id="reps" value={8} />
      </>
    );
    expect(screen.getByRole('textbox', { name: 'Reps' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Increase' })).toBeInTheDocument();
  });
});
