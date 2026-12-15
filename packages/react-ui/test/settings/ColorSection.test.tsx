/** `ColorSection`: the hero, slider and harmony behaviour, over a real `ThemeProvider`. */

import { describe, it, expect } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ColorSection } from '../../src/settings';

import { coloursOf, renderThemed } from './theme-harness';

/** A stored explicit preset, which a colour change must drop and a harmony change must keep. */
const BLUE = { state: { ...coloursOf('blue'), preset: 'blue' }, presetMode: 'explicit' } as const;

describe('ColorSection', () => {
  it('renders hero swatch, three sliders, and current values', () => {
    renderThemed(<ColorSection />, { state: { primaryHue: 180, lightness: 60, chroma: 25 } });

    expect(screen.getByText('Accent Color')).toBeInTheDocument();
    expect(screen.getByTestId('color-hero')).toBeInTheDocument();
    expect(screen.getByTestId('hue-slider')).toBeInTheDocument();
    expect(screen.getByTestId('lightness-slider')).toBeInTheDocument();
    expect(screen.getByTestId('chroma-slider')).toBeInTheDocument();
    expect(screen.getByText('180°')).toBeInTheDocument();
    expect(screen.getByText('60')).toBeInTheDocument();
    expect(screen.getByText('25')).toBeInTheDocument();
  });

  it.each([
    ['hue', '120', '120°', { primaryHue: 120 }],
    ['lightness', '72', '72', { lightness: 72 }],
    ['chroma', '30', '30', { chroma: 30 }],
  ] as const)(
    'stores a %s slider move and drops the stored preset',
    (name, value, shown, moved) => {
      const { saved } = renderThemed(<ColorSection />, BLUE);

      fireEvent.change(screen.getByTestId(`${name}-slider`), { target: { value } });

      expect(screen.getByText(shown)).toBeInTheDocument();
      expect(saved).toEqual([expect.objectContaining({ ...moved, preset: null })]);
    }
  );

  it('stores a hue quick-pick and drops the stored preset', async () => {
    const user = userEvent.setup();
    const { saved } = renderThemed(<ColorSection />, BLUE);

    await user.click(screen.getByRole('button', { name: 'Sky (210°)' }));

    expect(screen.getByText('210°')).toBeInTheDocument();
    expect(saved).toEqual([expect.objectContaining({ primaryHue: 210, preset: null })]);
  });

  it('does not show harmony options until fine-tune is expanded', () => {
    renderThemed(<ColorSection />);

    expect(screen.queryByTestId('harmony-options')).not.toBeInTheDocument();
  });

  it('expands fine-tune section and shows all harmony options', async () => {
    const user = userEvent.setup();
    renderThemed(<ColorSection />);

    const toggle = screen.getByTestId('fine-tune-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await user.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const harmonyGroup = screen.getByTestId('harmony-options');
    expect(harmonyGroup).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /triadic/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /tetradic/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /split complement/i })).toBeInTheDocument();
    // The `Complement` label is not `split complement`, so the group is scoped first.
    const complementButtons = harmonyGroup.querySelectorAll('button');
    const labels = Array.from(complementButtons).map((b) => b.textContent ?? '');
    expect(labels.some((t) => /^Complement1/.test(t) || /^Complement\b/.test(t))).toBe(true);
  });

  it('stores the chosen harmony, and keeps the stored preset', async () => {
    const user = userEvent.setup();
    const { saved } = renderThemed(<ColorSection />, BLUE);

    await user.click(screen.getByTestId('fine-tune-toggle'));
    await user.click(screen.getByRole('button', { name: /tetradic/i }));

    expect(screen.getByRole('button', { name: /tetradic/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: /^triadic/i })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect(saved).toEqual([expect.objectContaining({ harmony: 'tetradic', preset: 'blue' })]);
  });
});

// The stored `harmony: 'triadic'` selects the neutral branch that the design sweep rewrites.
// Pinning the class string keeps that swap reviewable.
describe('ColorSection design-language class strings', () => {
  it('paints the harmony icon tile as a surface-control square', async () => {
    const user = userEvent.setup();
    const { container } = renderThemed(<ColorSection />);
    await user.click(screen.getByTestId('fine-tune-toggle'));
    const tile =
      container.querySelector('#color-harmony-section')?.firstElementChild?.firstElementChild;
    expect(tile).not.toBeNull();
    expect(tile).toHaveClass('rounded-control', 'transition-colors', 'bg-surface-control');
  });
});
