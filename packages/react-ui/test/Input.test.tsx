/**
 * Tests for Input. What it shares with Textarea is in `text-fields.test.tsx`.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ownClasses } from './own-classes';
import { itForwardsHostProps } from './conformance';
import { Input, type InputSize } from '../src/components/Input';

describe('Input', () => {
  itForwardsHostProps({ render: (props) => <Input {...props} />, ref: HTMLInputElement });

  it('passes through type', () => {
    render(<Input type="email" />);
    expect(screen.getByRole('textbox')).toHaveAttribute('type', 'email');
  });

  it('applies destructive border when aria-invalid="true"', () => {
    render(<Input aria-invalid="true" />);
    expect(screen.getByRole('textbox')).toHaveClass('border-destructive-9');
  });

  describe('CVA variants', () => {
    const sizes: InputSize[] = ['sm', 'md', 'lg'];
    const invalidStates = [false, true] as const;
    const disabledStates = [false, true] as const;

    describe('size × invalid × disabled matrix', () => {
      for (const size of sizes) {
        for (const invalid of invalidStates) {
          for (const disabled of disabledStates) {
            const slug = `size=${size} invalid=${String(invalid)} disabled=${String(disabled)}`;
            it(`asserts the field's floor and invalid ring: ${slug}`, () => {
              const { container } = render(
                <Input
                  scale={size}
                  aria-invalid={invalid || undefined}
                  disabled={disabled}
                  placeholder="test"
                />
              );
              const field = container.firstChild as HTMLElement;
              expect(field.tagName).toBe('INPUT');
              expect(field).toHaveAttribute('placeholder', 'test');
              expect(field.getAttribute('aria-invalid')).toBe(invalid ? 'true' : null);
              if (disabled) expect(field).toBeDisabled();
              else expect(field).toBeEnabled();
              const classes = ownClasses(field).join(' ');
              expect(classes).toContain('w-full');
              expect(classes).toContain('bg-surface-page');
              expect(classes).toContain(
                invalid ? 'border-destructive-9' : 'border-border-interactive'
              );
              expect(classes).toContain(
                invalid ? 'border-destructive-9' : 'focus-visible:border-primary-8'
              );
            });
          }
        }
      }
    });
  });
});
