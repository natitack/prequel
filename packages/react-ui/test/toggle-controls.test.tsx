/**
 * What Checkbox and Switch share as standalone toggle controls. How each draws itself is in its
 * own file.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Checkbox } from '../src/components/Checkbox';
import { Switch } from '../src/components/Switch';

describe.each([
  { name: 'Checkbox', Control: Checkbox, role: 'checkbox' },
  { name: 'Switch', Control: Switch, role: 'switch' },
] as const)('$name', ({ Control, role }) => {
  it('renders a standalone control with no wrapping label', () => {
    const { container } = render(<Control />);
    expect(screen.getByRole(role)).toBeInTheDocument();
    expect((container.firstChild as HTMLElement).tagName).not.toBe('LABEL');
  });

  it('pairs with an external <label htmlFor> for its accessible name', () => {
    render(
      <>
        <Control id="setting" />
        <label htmlFor="setting">Setting</label>
      </>
    );
    expect(screen.getByRole(role, { name: 'Setting' })).toBeInTheDocument();
  });

  it('toggles on click', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Control onCheckedChange={onChange} />);

    await user.click(screen.getByRole(role));
    expect(onChange).toHaveBeenCalledWith(true, expect.anything());
  });

  it('respects controlled checked state', () => {
    render(<Control checked />);
    expect(screen.getByRole(role)).toHaveAttribute('aria-checked', 'true');
  });

  it('can be disabled', () => {
    render(<Control disabled />);
    expect(screen.getByRole(role)).toHaveAttribute('aria-disabled', 'true');
  });

  it("keeps a press that starts on it from a drawer's swipe, so a mouse click inside one toggles it", () => {
    render(<Control />);
    expect(screen.getByRole(role)).toHaveAttribute('data-base-ui-swipe-ignore', '');
  });

  it('merges className onto the control', () => {
    render(<Control className="ml-2" />);
    expect(screen.getByRole(role)).toHaveClass('ml-2');
  });

  describe('keyboard interactions', () => {
    it('Space key toggles aria-checked from "false" to "true"', async () => {
      const user = userEvent.setup();
      render(<Control />);

      const control = screen.getByRole(role);
      expect(control).toHaveAttribute('aria-checked', 'false');

      control.focus();
      expect(control).toHaveFocus();

      await user.keyboard(' ');
      expect(control).toHaveAttribute('aria-checked', 'true');
    });

    it('Space key calls onCheckedChange with true when initially off', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<Control onCheckedChange={onChange} />);

      screen.getByRole(role).focus();
      await user.keyboard(' ');

      expect(onChange).toHaveBeenCalledWith(true, expect.anything());
    });
  });
});
