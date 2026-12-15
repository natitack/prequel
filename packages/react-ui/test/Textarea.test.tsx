/**
 * Tests for Textarea. What it shares with Input is in `text-fields.test.tsx`.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ownClasses } from './own-classes';
import { itForwardsHostProps } from './conformance';
import userEvent from '@testing-library/user-event';
import { Field } from '@base-ui/react/field';
import { Textarea, type TextareaSize } from '../src/components/Textarea';

describe('Textarea', () => {
  itForwardsHostProps({ render: (props) => <Textarea {...props} />, ref: HTMLTextAreaElement });

  describe('HTML attributes', () => {
    it('passes through rows', () => {
      render(<Textarea rows={5} />);
      expect(screen.getByRole('textbox')).toHaveAttribute('rows', '5');
    });
  });

  describe('interactions', () => {
    it('handles multiline input', async () => {
      const user = userEvent.setup();
      render(<Textarea />);

      const textarea = screen.getByRole('textbox');
      await user.type(textarea, 'Line 1{Enter}Line 2{Enter}Line 3');
      expect(textarea).toHaveValue('Line 1\nLine 2\nLine 3');
    });

    it('handles keyboard shortcuts', async () => {
      const user = userEvent.setup();
      const handleKeyDown = vi.fn();
      render(<Textarea onKeyDown={handleKeyDown} />);

      const textarea = screen.getByRole('textbox');
      await user.click(textarea);
      await user.keyboard('{Control>}a{/Control}');
      expect(handleKeyDown).toHaveBeenCalled();
    });
  });

  describe('styling', () => {
    it('transitions colour on the design default, with no duration of its own', () => {
      render(<Textarea />);
      const textarea = screen.getByRole('textbox');
      expect(textarea).toHaveClass('transition-colors');
      expect(textarea.className).not.toMatch(/\b(?:duration|ease)-/);
    });
  });

  describe('value management', () => {
    it('updates value on typing', async () => {
      const user = userEvent.setup();
      render(<Textarea />);

      const textarea = screen.getByRole('textbox');
      await user.type(textarea, 'Hello World');
      expect(textarea).toHaveValue('Hello World');
    });

    it('clears value on backspace', async () => {
      const user = userEvent.setup();
      render(<Textarea defaultValue="Test" />);

      const textarea = screen.getByRole('textbox');
      await user.clear(textarea);
      expect(textarea).toHaveValue('');
    });

    it('maintains controlled value', async () => {
      const user = userEvent.setup();
      const handleChange = vi.fn();
      render(<Textarea value="fixed" onChange={handleChange} />);

      const textarea = screen.getByRole('textbox');
      expect(textarea).toHaveValue('fixed');

      await user.type(textarea, 'a');
      expect(handleChange).toHaveBeenCalled();
      // Value stays fixed since we're not updating it in the test
      expect(textarea).toHaveValue('fixed');
    });
  });

  describe('CVA variants', () => {
    const sizes: TextareaSize[] = ['sm', 'md', 'lg'];
    const invalidStates = [false, true] as const;
    const disabledStates = [false, true] as const;

    describe('size × invalid × disabled matrix', () => {
      for (const size of sizes) {
        for (const invalid of invalidStates) {
          for (const disabled of disabledStates) {
            const slug = `size=${size} invalid=${String(invalid)} disabled=${String(disabled)}`;
            it(`asserts the field's floor and invalid ring: ${slug}`, () => {
              const { container } = render(
                <Textarea
                  scale={size}
                  aria-invalid={invalid || undefined}
                  disabled={disabled}
                  placeholder="test"
                />
              );
              const field = container.firstChild as HTMLElement;
              expect(field.tagName).toBe('TEXTAREA');
              expect(field).toHaveAttribute('placeholder', 'test');
              expect(field.getAttribute('aria-invalid')).toBe(invalid ? 'true' : null);
              if (disabled) expect(field).toBeDisabled();
              else expect(field).toBeEnabled();
              const classes = ownClasses(field).join(' ');
              expect(classes).toContain('w-full');
              expect(classes).toContain('bg-surface-page');
              expect(classes).toContain('resize-y');
              expect(classes).toContain(
                invalid ? 'border-destructive-9' : 'focus-visible:border-primary-8'
              );
            });
          }
        }
      }
    });
  });

  describe('autoResize', () => {
    it('applies field-sizing-content + resize-none when set', () => {
      render(<Textarea autoResize />);
      const el = screen.getByRole('textbox');
      expect(el).toHaveClass('field-sizing-content', 'resize-none');
      expect(el).not.toHaveClass('resize-y');
    });

    it('gives the field a row per line of text where field-sizing is missing', () => {
      const scroll = vi
        .spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get')
        .mockImplementation(function (this: HTMLTextAreaElement) {
          return 16 + 24 * Math.max(1, this.value.split('\n').length);
        });
      // happy-dom answers yes for every property; Safari and Firefox answer no.
      vi.stubGlobal('CSS', { supports: () => false });
      const style = vi.spyOn(globalThis, 'getComputedStyle').mockReturnValue({
        lineHeight: '24px',
        fontSize: '16px',
        paddingTop: '8px',
        paddingBottom: '8px',
      } as CSSStyleDeclaration);
      try {
        const { rerender } = render(<Textarea autoResize rows={1} value="one" readOnly />);
        const el = screen.getByRole<HTMLTextAreaElement>('textbox');
        expect(Number(el.rows)).toBe(1);
        rerender(<Textarea autoResize rows={1} value={'one\ntwo\nthree'} readOnly />);
        expect(Number(el.rows)).toBe(3);
        expect(el.style.height).toBe('');
        rerender(<Textarea rows={1} value={'one\ntwo\nthree'} readOnly />);
        expect(Number(el.rows)).toBe(1);
      } finally {
        scroll.mockRestore();
        style.mockRestore();
        vi.unstubAllGlobals();
      }
    });
  });

  describe('inside and outside a Field', () => {
    it('takes its name and description from the Field it sits in', () => {
      render(
        <Field.Root>
          <Field.Label>Notes</Field.Label>
          <Textarea />
          <Field.Description>Shown on the session page.</Field.Description>
        </Field.Root>
      );
      const field = screen.getByRole('textbox', { name: 'Notes' });
      expect(field.tagName).toBe('TEXTAREA');
      expect(field).toHaveAccessibleDescription('Shown on the session page.');
    });

    it('takes the Field’s disabled state', () => {
      render(
        <Field.Root disabled>
          <Field.Label>Notes</Field.Label>
          <Textarea />
        </Field.Root>
      );
      expect(screen.getByRole('textbox', { name: 'Notes' })).toBeDisabled();
    });

    it('outside a Field, is named by a native label and keeps the caller’s id', () => {
      render(
        <>
          <label htmlFor="message">Message</label>
          <Textarea id="message" aria-describedby="hint" />
          <p id="hint">Enter sends.</p>
        </>
      );
      const field = screen.getByRole('textbox', { name: 'Message' });
      expect(field).toHaveAttribute('id', 'message');
      expect(field).not.toHaveAttribute('aria-labelledby');
      expect(field).toHaveAccessibleDescription('Enter sends.');
    });

    it('outside a Field, a composer’s Enter handler still sees the key and can stop the newline', async () => {
      const user = userEvent.setup();
      const onSend = vi.fn();
      render(
        <Textarea
          aria-label="Message"
          defaultValue="Hi"
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              onSend(event.currentTarget.value);
            }
          }}
        />
      );
      const field = screen.getByRole('textbox', { name: 'Message' });
      await user.click(field);
      await user.keyboard('{Enter}');
      expect(onSend).toHaveBeenCalledWith('Hi');
      expect(field).toHaveValue('Hi');
      await user.keyboard('{Shift>}{Enter}{/Shift}');
      expect(field).toHaveValue('Hi\n');
    });
  });
});
