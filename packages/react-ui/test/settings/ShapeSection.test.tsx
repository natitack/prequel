/** `ShapeSection`: the radius slider and its live preview, over a real `ThemeProvider`. */

import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ShapeSection, RADIUS_STOPS } from '../../src/settings';

import { renderThemed } from './theme-harness';

describe('ShapeSection', () => {
  it('renders the Shape heading, slider, and preview card+button', () => {
    renderThemed(<ShapeSection />, { state: { radius: 0.5 } });

    expect(screen.getByText('Shape')).toBeInTheDocument();
    expect(screen.getByTestId('radius-slider')).toBeInTheDocument();
    expect(screen.getByTestId('shape-preview-card')).toBeInTheDocument();
    expect(screen.getByTestId('shape-preview-button')).toBeInTheDocument();
  });

  it('exposes all five snap-stop labels underneath the slider', () => {
    renderThemed(<ShapeSection />);

    for (const stop of RADIUS_STOPS) {
      // Labels render as their numeric value ("0", "0.25", "0.5", "0.75", "1")
      expect(screen.getByText(String(stop))).toBeInTheDocument();
    }
    expect(RADIUS_STOPS).toHaveLength(5);
  });

  it('reflects the current radius value in the readout', () => {
    renderThemed(<ShapeSection />, { state: { radius: 0.75 } });

    expect(screen.getByTestId('radius-value')).toHaveTextContent('0.75rem');
  });

  it('binds the preview Card and Button to the radius scale', () => {
    renderThemed(<ShapeSection />, { state: { radius: 0.25 } });

    // Radius tracks the slider through the `--r-*` tokens, not a raw `var(--radius)`.
    expect(screen.getByTestId('shape-preview-card')).toHaveClass('rounded-surface');
    expect(screen.getByTestId('shape-preview-button')).toHaveClass('rounded-control');
  });

  it('renders as a native range input with the correct snap-step config', () => {
    renderThemed(<ShapeSection />, { state: { radius: 0.5 } });

    const slider = screen.getByTestId('radius-slider') as HTMLInputElement;
    expect(slider.tagName).toBe('INPUT');
    expect(slider.type).toBe('range');
    expect(slider.min).toBe('0');
    expect(slider.max).toBe('1');
    expect(slider.step).toBe('0.25');
    expect(slider.value).toBe('0.5');
    expect(slider.name).toBe('radius');
  });

  it('moves the radius to the chosen stop: the readout, the page and storage follow', () => {
    const { saved } = renderThemed(<ShapeSection />, { state: { radius: 0.5 } });

    fireEvent.change(screen.getByTestId('radius-slider'), { target: { value: '0.75' } });

    expect(screen.getByTestId('radius-value')).toHaveTextContent('0.75rem');
    expect(document.documentElement.style.getPropertyValue('--radius')).toBe('0.75rem');
    expect(saved.map((state) => state.radius)).toEqual([0.75]);
  });

  it('reaches every one of the five snap stops', () => {
    // Each `change` must differ from the last, or `fireEvent.change` may coalesce it.
    const { saved } = renderThemed(<ShapeSection />, { state: { radius: 0.1 } });

    const slider = screen.getByTestId('radius-slider') as HTMLInputElement;
    const shown: string[] = [];
    for (const stop of RADIUS_STOPS) {
      fireEvent.change(slider, { target: { value: String(stop) } });
      shown.push(screen.getByTestId('radius-value').textContent ?? '');
    }

    expect(saved.map((state) => state.radius)).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(shown).toEqual(['0.00rem', '0.25rem', '0.50rem', '0.75rem', '1.00rem']);
  });

  it('exposes the slider via role=slider with aria-valuemin / max / now', () => {
    renderThemed(<ShapeSection />, { state: { radius: 0.25 } });

    const slider = screen.getByRole('slider', { name: 'Corner radius' });
    expect(slider).toHaveAttribute('aria-valuemin', '0');
    expect(slider).toHaveAttribute('aria-valuemax', '1');
    expect(slider).toHaveAttribute('aria-valuenow', '0.25');
    expect(slider).toHaveAttribute('aria-valuetext', '0.25 rem');
  });

  it('does not render a reset button by default', () => {
    renderThemed(<ShapeSection />);

    expect(screen.queryByTestId('shape-reset')).not.toBeInTheDocument();
  });

  it('renders a reset button when showReset + onReset are provided and fires it on click', async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();
    renderThemed(<ShapeSection showReset onReset={onReset} />);

    const resetBtn = screen.getByTestId('shape-reset');
    expect(resetBtn).toBeInTheDocument();
    await user.click(resetBtn);
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
