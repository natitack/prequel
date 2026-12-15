/**
 * Tests for Slider component
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ownClasses } from './own-classes';
import { Slider, type SliderSize } from '../src/components/Slider';

describe('Slider', () => {
  it('renders slider role', () => {
    render(<Slider aria-label="Volume" defaultValue={50} />);
    expect(screen.getByRole('slider')).toBeInTheDocument();
  });

  it('renders with min and max configuration', () => {
    render(<Slider aria-label="Volume" min={0} max={100} defaultValue={50} />);
    const slider = screen.getByRole('slider');
    // Base UI sets value attributes on the slider thumb
    expect(slider).toHaveAttribute('aria-valuenow', '50');
  });

  it('sets current value', () => {
    render(<Slider aria-label="Volume" value={75} />);
    const slider = screen.getByRole('slider');
    expect(slider).toHaveAttribute('aria-valuenow', '75');
  });

  it('can be disabled', () => {
    render(<Slider aria-label="Volume" disabled defaultValue={50} />);
    expect(screen.getByRole('slider')).toBeDisabled();
  });

  it('applies custom className', () => {
    const { container } = render(
      <Slider aria-label="Volume" defaultValue={50} className="custom-slider" />
    );
    expect(container.firstChild).toHaveClass('custom-slider');
  });

  // user.click on the Base UI Slider thumb is slow under happy-dom + coverage
  // instrumentation (Base UI's pointer-capture dance goes through a bigger
  // transform pipeline in happy-dom than in jsdom). 15s accommodates both.
  it('calls onValueChange callback', async () => {
    const { userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const handleChange = vi.fn();
    render(<Slider aria-label="Volume" defaultValue={50} onValueChange={handleChange} />);
    const slider = screen.getByRole('slider');
    // Focus and use keyboard to change value
    await user.click(slider);
    await user.keyboard('{ArrowRight}');
    expect(handleChange).toHaveBeenCalled();
  }, 15000);

  it('calls onValueCommitted callback on keyboard interaction', async () => {
    const { userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const handleCommit = vi.fn();
    render(<Slider aria-label="Volume" defaultValue={50} onValueCommitted={handleCommit} />);
    const slider = screen.getByRole('slider');
    await user.click(slider);
    await user.keyboard('{ArrowRight}');
    expect(handleCommit).toHaveBeenCalled();
  }, 15000);

  it('renders with custom trackStyle and hides indicator', () => {
    const { container } = render(
      <Slider
        aria-label="Color"
        defaultValue={50}
        trackStyle={{ background: 'linear-gradient(red, blue)' }}
      />
    );
    // When trackStyle is provided, the Indicator should not render
    expect(container.querySelector('[class*="bg-primary-9"]')).not.toBeInTheDocument();
  });

  it('supports name prop for form integration', () => {
    render(<Slider aria-label="Volume" defaultValue={50} name="volume" />);
    expect(screen.getByRole('slider')).toBeInTheDocument();
  });

  describe('CVA variants', () => {
    const sizes: SliderSize[] = ['sm', 'md', 'lg'];
    const disabledStates = [false, true] as const;

    describe('size × disabled matrix', () => {
      for (const size of sizes) {
        for (const disabled of disabledStates) {
          const slug = `size=${size} disabled=${String(disabled)}`;
          it(`asserts the root's touch floor: ${slug}`, () => {
            const { container } = render(
              <Slider aria-label="Volume" defaultValue={50} size={size} disabled={disabled} />
            );
            const root = container.firstChild as HTMLElement;
            expect(root).toHaveAttribute('role', 'group');
            const input = screen.getByRole('slider', { name: 'Volume' });
            expect(input).toHaveAttribute('type', 'range');
            expect(input).toHaveAttribute('aria-valuenow', '50');
            expect(input).toHaveAttribute('min', '0');
            expect(input).toHaveAttribute('max', '100');
            expect(input).toHaveAttribute('aria-orientation', 'horizontal');
            if (disabled) expect(input).toBeDisabled();
            else expect(input).toBeEnabled();
            // Root, control, track, indicator and thumb all carry the state.
            const parts = [...root.querySelectorAll('div'), root];
            expect(parts).toHaveLength(5);
            for (const part of parts) {
              expect(part).toHaveAttribute('data-orientation', 'horizontal');
              expect(part.hasAttribute('data-disabled')).toBe(disabled);
            }
            // The indicator fills to the value; the thumb sits at it.
            expect(root.querySelector('[data-index="0"]')).toContainElement(input);
            const classes = ownClasses(root).join(' ');
            expect(classes).toContain('relative flex items-center font-sans');
            expect(classes).toContain(size === 'lg' ? 'min-h-12' : 'min-h-11');
          });
        }
      }
    });
  });

  describe('range / multi-thumb + marks', () => {
    it('renders one thumb per value in a range slider', () => {
      render(<Slider aria-label="Range" defaultValue={[20, 80]} />);
      const thumbs = screen.getAllByRole('slider');
      expect(thumbs).toHaveLength(2);
      expect(thumbs[0]).toHaveAttribute('aria-valuenow', '20');
      expect(thumbs[1]).toHaveAttribute('aria-valuenow', '80');
    });

    it('calls onValueChange when a range thumb moves', async () => {
      const { default: userEvent } = await import('@testing-library/user-event');
      const user = userEvent.setup();
      const onValueChange = vi.fn();
      render(<Slider aria-label="Range" defaultValue={[20, 80]} onValueChange={onValueChange} />);
      const thumbs = screen.getAllByRole('slider');
      thumbs[0].focus();
      await user.keyboard('{ArrowRight}');
      expect(onValueChange).toHaveBeenCalled();
    });

    it('renders tick marks (bare + labelled) at the correct positions', () => {
      const { container } = render(
        <Slider
          aria-label="Marked"
          min={0}
          max={100}
          defaultValue={50}
          marks={[0, 50, { value: 100, label: 'Max' }]}
        />
      );
      const ticks = container.querySelectorAll('[data-slider-mark]');
      expect(ticks).toHaveLength(3);
      expect(screen.getByText('Max')).toBeInTheDocument();
      expect((ticks[1] as HTMLElement).style.left).toBe('50%');
    });
  });
});
