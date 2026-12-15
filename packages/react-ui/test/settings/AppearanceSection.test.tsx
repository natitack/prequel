/**
 * Tests for `AppearanceSection`: the mode toggle and preset swatches, over a real
 * `ThemeProvider`. Each test loads the stored colours its preset state needs.
 */

import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppearanceSection } from '../../src/settings';
import { THEME_PRESETS } from '../../src/theme';

import { coloursOf, renderThemed } from './theme-harness';

describe('AppearanceSection', () => {
  it('renders an "Appearance" heading and all 8 preset swatches', () => {
    renderThemed(<AppearanceSection />);

    expect(screen.getByText('Appearance')).toBeInTheDocument();
    expect(screen.getByTestId('preset-grid')).toBeInTheDocument();
    for (const p of THEME_PRESETS) {
      expect(screen.getByRole('button', { name: `${p.label} preset` })).toBeInTheDocument();
    }
    expect(THEME_PRESETS).toHaveLength(8);
  });

  it('renders mode segmented control with all three options, the stored one pressed', () => {
    renderThemed(<AppearanceSection />, { state: { mode: 'light' } });

    // Accessible name comes from visible text content ("System" / "Light" / "Dark").
    expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'System' })).toHaveAttribute('aria-pressed', 'false');
  });

  it.each(THEME_PRESETS.map((p) => [p.id, p.label] as const))(
    'stores the %s preset and its colours when the %s swatch is clicked',
    async (id, label) => {
      const user = userEvent.setup();
      const { saved } = renderThemed(<AppearanceSection />, { presetMode: 'explicit' });

      await user.click(screen.getByRole('button', { name: `${label} preset` }));

      expect(saved.at(-1)).toMatchObject({ preset: id, ...coloursOf(id) });
      expect(screen.getByRole('button', { name: `${label} preset` })).toHaveAttribute(
        'aria-pressed',
        'true'
      );
      expect(screen.queryByTestId('preset-custom')).not.toBeInTheDocument();
    }
  );

  it('renders "Custom" label when no preset is active', () => {
    // Keyed off `activePreset`: the stored colours match no preset.
    renderThemed(<AppearanceSection />);

    expect(screen.getByTestId('preset-custom')).toBeInTheDocument();
    expect(screen.getByText('Custom')).toBeInTheDocument();
  });

  it('does NOT render "Custom" label when a preset is stored', () => {
    renderThemed(<AppearanceSection />, { state: { preset: 'slate' }, presetMode: 'explicit' });

    expect(screen.queryByTestId('preset-custom')).not.toBeInTheDocument();
    expect(screen.queryByText('Custom')).not.toBeInTheDocument();
  });

  it('tracks a DERIVED active preset, where the raw preset field stays null', () => {
    renderThemed(<AppearanceSection />, { state: { ...coloursOf('slate'), preset: null } });

    expect(screen.getByRole('button', { name: 'Slate preset' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.queryByTestId('preset-custom')).not.toBeInTheDocument();
  });

  it('applies active border + ring classes to the selected preset swatch', () => {
    renderThemed(<AppearanceSection />, { state: coloursOf('slate') });

    const slateButton = screen.getByRole('button', { name: 'Slate preset' });
    expect(slateButton).toHaveClass('border-primary-9');
    expect(slateButton).toHaveClass('ring-primary-8');
    expect(slateButton).toHaveAttribute('aria-pressed', 'true');

    // Other swatches should not carry the active classes
    const zincButton = screen.getByRole('button', { name: 'Zinc preset' });
    expect(zincButton).not.toHaveClass('border-primary-9');
    expect(zincButton).toHaveAttribute('aria-pressed', 'false');
  });
});
