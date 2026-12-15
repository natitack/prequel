/**
 * The cards together over a real `ThemeProvider`: what a commit writes to the page as well as to
 * storage, in both `presetMode` settings.
 */
import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppearanceSection, ShapeSection } from '../../src/settings';

import { renderThemed } from './theme-harness';

const LIGHT = { mode: 'light' } as const;

describe('settings over a real ThemeProvider', () => {
  it('writes the secondary scale, because the stored state opts in', () => {
    renderThemed(<AppearanceSection />, { state: LIGHT, presetMode: 'explicit' });

    // No `:root` fallback exists for these, so their presence proves the product opted in.
    expect(document.documentElement.style.getPropertyValue('--secondary-9')).toMatch(/^#/);
    expect(document.documentElement.style.getPropertyValue('--secondary-foreground')).toMatch(/^#/);
  });

  it('applies a preset and persists it in explicit mode', async () => {
    const user = userEvent.setup();
    const { saved } = renderThemed(<AppearanceSection />, { state: LIGHT, presetMode: 'explicit' });

    await user.click(screen.getByRole('button', { name: 'Rose preset' }));

    const last = saved.at(-1);
    expect(last?.preset).toBe('rose');
    expect(last?.primaryHue).toBe(18);
    expect(screen.getByRole('button', { name: 'Rose preset' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('applies the same preset in derived mode WITHOUT storing a preset id', async () => {
    const user = userEvent.setup();
    const { saved } = renderThemed(<AppearanceSection />, { state: LIGHT, presetMode: 'derived' });

    await user.click(screen.getByRole('button', { name: 'Rose preset' }));

    const last = saved.at(-1);
    expect(last?.preset).toBeNull();
    expect(last?.primaryHue).toBe(18);
    // The swatch stays highlighted: `activePreset` is matched from the colours, not `preset`.
    expect(screen.getByRole('button', { name: 'Rose preset' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.queryByTestId('preset-custom')).not.toBeInTheDocument();
  });

  it('moves the mode, the dark class, and the persisted state together', async () => {
    const user = userEvent.setup();
    const { saved } = renderThemed(<AppearanceSection />, { state: LIGHT, presetMode: 'explicit' });

    await user.click(screen.getByRole('button', { name: 'Dark' }));

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(saved.at(-1)?.mode).toBe('dark');
  });

  it('drives --radius, which the whole three-tier radius scale derives from', () => {
    renderThemed(<ShapeSection />, { state: LIGHT, presetMode: 'explicit' });

    const slider = screen.getByTestId('radius-slider') as HTMLInputElement;
    expect(slider.value).toBe('0.5');
    expect(document.documentElement.style.getPropertyValue('--radius')).toBe('0.5rem');
  });

  it('shows a per-section reset only when the caller says the field diverges', async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();
    const { rerender } = renderThemed(<ShapeSection />, { state: LIGHT, presetMode: 'explicit' });
    expect(screen.queryByTestId('shape-reset')).not.toBeInTheDocument();

    rerender(<ShapeSection showReset onReset={onReset} />);
    await user.click(screen.getByTestId('shape-reset'));
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
