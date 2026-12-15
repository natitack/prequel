/**
 * What Input and Textarea share as text fields. What each does alone is in its own file.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Input } from '../src/components/Input';
import { Textarea } from '../src/components/Textarea';

describe.each([
  { name: 'Input', Field: Input, tag: 'INPUT' },
  { name: 'Textarea', Field: Textarea, tag: 'TEXTAREA' },
] as const)('$name', ({ Field, tag }) => {
  it('renders as a textbox of its own element', () => {
    render(<Field />);
    expect(screen.getByRole('textbox').tagName).toBe(tag);
  });

  it('renders md scale by default', () => {
    render(<Field />);
    expect(screen.getByRole('textbox')).toHaveClass('text-base');
  });

  describe('HTML attributes', () => {
    it('passes through disabled', () => {
      render(<Field disabled />);
      expect(screen.getByRole('textbox')).toBeDisabled();
    });

    it('passes through required', () => {
      render(<Field required />);
      expect(screen.getByRole('textbox')).toBeRequired();
    });

    it('passes through name', () => {
      render(<Field name="notes" />);
      expect(screen.getByRole('textbox')).toHaveAttribute('name', 'notes');
    });
  });

  describe('interactions', () => {
    it('handles onChange', async () => {
      const user = userEvent.setup();
      const handleChange = vi.fn();
      render(<Field onChange={handleChange} />);

      await user.type(screen.getByRole('textbox'), 'test');
      expect(handleChange).toHaveBeenCalled();
    });

    it('handles controlled value', () => {
      render(<Field value="initial" onChange={vi.fn()} />);
      expect(screen.getByRole('textbox')).toHaveValue('initial');
    });

    it('handles uncontrolled defaultValue', () => {
      render(<Field defaultValue="default" />);
      expect(screen.getByRole('textbox')).toHaveValue('default');
    });

    it('handles focus and blur', async () => {
      const user = userEvent.setup();
      const handleFocus = vi.fn();
      const handleBlur = vi.fn();
      render(<Field onFocus={handleFocus} onBlur={handleBlur} />);

      await user.click(screen.getByRole('textbox'));
      expect(handleFocus).toHaveBeenCalled();

      await user.tab();
      expect(handleBlur).toHaveBeenCalled();
    });
  });

  it('has disabled styling classes', () => {
    render(<Field disabled />);
    const field = screen.getByRole('textbox');
    expect(field).toHaveClass('disabled:opacity-50');
    expect(field).toHaveClass('disabled:cursor-not-allowed');
    expect(field).toHaveClass('disabled:bg-surface-control');
  });

  describe('invalid state', () => {
    it('applies destructive border when aria-invalid=true', () => {
      render(<Field aria-invalid />);
      const field = screen.getByRole('textbox');
      expect(field).toHaveClass('border-destructive-9');
      // One focus ring, unconditionally: invalid is carried by the border alone.
      expect(field).toHaveClass('focus-visible:ring-primary-8');
      expect(field.className).not.toContain('ring-destructive');
    });

    it('does not apply active destructive border when aria-invalid is absent', () => {
      render(<Field />);
      expect(screen.getByRole('textbox')).not.toHaveClass('border-destructive-9');
    });
  });
});
