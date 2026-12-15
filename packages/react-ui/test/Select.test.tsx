/**
 * Tests for Select, the Base UI listbox compound.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  SelectGroup,
  SelectGroupLabel,
  selectTriggerVariants,
  selectItemVariants,
  type SelectSize,
} from '../src/components/Select';
import { Z_LISTBOX } from '../src/lib/z-index';
import { installPortalRoot } from '../src/test-setup';
import { describeOverlay } from './overlay';

const ITEMS = { apple: 'Apple', banana: 'Banana', cherry: 'Cherry' };

function select(props: Partial<React.ComponentProps<typeof Select>> = {}) {
  return (
    <Select items={ITEMS} {...props}>
      <SelectTrigger id="fruit" data-testid="fruit-trigger" aria-label="Fruit">
        <SelectValue placeholder="Pick one" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectGroupLabel>Fruit</SelectGroupLabel>
          <SelectItem value="apple">Apple</SelectItem>
          <SelectItem value="banana">Banana</SelectItem>
          <SelectItem value="cherry" disabled>
            Cherry
          </SelectItem>
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

const renderSelect = (props: Partial<React.ComponentProps<typeof Select>> = {}) =>
  render(select(props));

describe('Select', () => {
  installPortalRoot();

  it('renders a trigger button, not a native <select>', () => {
    renderSelect();
    const trigger = screen.getByRole('combobox');
    expect(trigger.tagName).toBe('BUTTON');
    expect(trigger).toHaveAttribute('data-testid', 'fruit-trigger');
    expect(trigger).toHaveAttribute('id', 'fruit');
    expect(document.querySelector('select')).toBeNull();
  });

  it('shows the placeholder when no value is selected', () => {
    renderSelect();
    expect(screen.getByText('Pick one')).toBeInTheDocument();
  });

  it('opens the listbox and selects an item, firing onValueChange', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderSelect({ onValueChange });

    await user.click(screen.getByRole('combobox'));
    await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());

    await user.click(screen.getByRole('option', { name: 'Banana' }));
    expect(onValueChange).toHaveBeenCalledWith('banana');
  });

  it('reflects a controlled value on the trigger', () => {
    renderSelect({ value: 'apple' });
    expect(screen.getByRole('combobox')).toHaveTextContent('Apple');
  });

  it('renders a group label inside the open listbox', async () => {
    const user = userEvent.setup();
    renderSelect();
    await user.click(screen.getByRole('combobox'));
    await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());
    expect(screen.getByText('Fruit')).toBeInTheDocument();
  });

  describeOverlay({
    render: () => select(),
    open: async (user) => {
      await user.click(screen.getByRole('combobox'));
    },
    popup: () => document.querySelector('[data-select-popup]'),
    zIndex: Z_LISTBOX,
  });

  it('can be disabled', () => {
    renderSelect({ disabled: true });
    expect(screen.getByRole('combobox')).toBeDisabled();
  });

  describe('CVA variants', () => {
    const sizes: SelectSize[] = ['sm', 'md', 'lg'];
    for (const scale of sizes) {
      it(`applies the ${scale} trigger scale`, () => {
        render(
          <Select>
            <SelectTrigger scale={scale} data-testid="t">
              <SelectValue placeholder="x" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="a">A</SelectItem>
            </SelectContent>
          </Select>
        );
        expect(screen.getByTestId('t')).toHaveClass('py-[var(--density-pad-input-y)]');
      });
    }
  });
});

// The class string IS the artifact under review when the design-language sweep
// swaps a literal neutral step for its role token. Snapshotting the CVA output
// directly is a pure string compare — no render, no DOM, no Base UI id counter —
// so the swap's diff becomes the evidence that it was a role swap and nothing else.
describe('Select design-language class strings', () => {
  it('gives the md trigger its desktop min-height', () => {
    const classes = selectTriggerVariants({ scale: 'md' });
    expect(classes).toContain('min-h-11 md:min-h-10');
    expect(classes).toContain('rounded-control');
  });

  it('gives the item the touch floor and highlight fill', () => {
    const classes = selectItemVariants();
    expect(classes).toContain('min-h-11 md:min-h-0');
    expect(classes).toContain('data-[highlighted]:bg-surface-control');
  });
});
