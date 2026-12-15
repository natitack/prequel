/**
 * The field-level controls, standalone, for apps that compose their own layouts.
 * Card-level suites cover each section's composition; these cover the controls directly.
 */
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ColorSliders, PresetSwatches, ThemeModeControl, ThemeSlider } from '../../src/settings';
import { THEME_PRESETS } from '../../src/theme';

import { coloursOf, renderThemed } from './theme-harness';

describe('ThemeModeControl', () => {
  it('renders all three modes and switches to the one clicked', async () => {
    const user = userEvent.setup();
    const { saved } = renderThemed(<ThemeModeControl />, { state: { mode: 'system' } });

    expect(screen.getByRole('group', { name: 'Theme' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dark' }));

    expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'System' })).toHaveAttribute('aria-pressed', 'false');
    expect(saved.map((state) => state.mode)).toEqual(['dark']);
  });

  it('marks exactly the current mode as pressed', () => {
    renderThemed(<ThemeModeControl />, { state: { mode: 'light' } });

    expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'System' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('restates nothing in a tooltip unless asked to', () => {
    const { rerender } = renderThemed(<ThemeModeControl />, { state: { mode: 'system' } });
    expect(screen.getByRole('button', { name: 'Dark' })).not.toHaveAttribute('title');

    rerender(<ThemeModeControl showDescriptions />);
    expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute(
      'title',
      'Always use dark mode'
    );
  });

  it('keeps an accessible name for every segment in iconOnly mode', () => {
    // Names come from `ariaLabel`: labels in a `hidden sm:inline` span vanish below `sm`.
    renderThemed(<ThemeModeControl iconOnly />, { state: { mode: 'system' } });

    for (const name of ['System', 'Light', 'Dark']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'System' })).toHaveTextContent('');
  });

  it('fills its container on request, the segments sharing the width', () => {
    const { rerender } = renderThemed(<ThemeModeControl />);
    expect(screen.getByRole('group', { name: 'Theme' }).className).not.toContain('w-full');

    rerender(<ThemeModeControl fullWidth />);
    expect(screen.getByRole('group', { name: 'Theme' }).className).toContain('w-full');
    expect(screen.getByRole('button', { name: 'Dark' }).className).toContain('flex-1');
  });

  it('accepts a custom group label', () => {
    renderThemed(<ThemeModeControl ariaLabel="Theme" />);
    expect(screen.getByRole('group', { name: 'Theme' })).toBeInTheDocument();
  });
});

describe('PresetSwatches', () => {
  it('renders every preset as a tile and applies the one clicked', async () => {
    const user = userEvent.setup();
    const { saved } = renderThemed(<PresetSwatches />);

    expect(screen.getAllByRole('button')).toHaveLength(THEME_PRESETS.length);
    await user.click(screen.getByRole('button', { name: 'Slate preset' }));

    expect(screen.getByRole('button', { name: 'Slate preset' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    // Derived mode: the colours are what is stored, and they are what makes Slate active.
    expect(saved).toEqual([expect.objectContaining({ ...coloursOf('slate'), preset: null })]);
  });

  it('renders the dot variant with per-preset accessible names', async () => {
    const user = userEvent.setup();
    const { saved } = renderThemed(<PresetSwatches variant="dot" />, {
      state: coloursOf('blue'),
    });

    expect(screen.getByRole('group', { name: 'Color preset' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Blue' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Rose' }));

    expect(screen.getByRole('button', { name: 'Rose' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Blue' })).toHaveAttribute('aria-pressed', 'false');
    expect(saved).toEqual([expect.objectContaining(coloursOf('rose'))]);
  });

  it('never moves geometry on hover, in either variant (rule 5)', () => {
    const { container, rerender } = renderThemed(<PresetSwatches variant="dot" />, {
      state: coloursOf('blue'),
    });
    expect(container.innerHTML).not.toContain('hover:scale');
    rerender(<PresetSwatches />);
    expect(container.innerHTML).not.toContain('hover:scale');
  });

  it('hides the Custom affordance unless asked for it', () => {
    const { rerender } = renderThemed(<PresetSwatches />);
    expect(screen.queryByTestId('preset-custom')).not.toBeInTheDocument();

    rerender(<PresetSwatches showCustom />);
    expect(screen.getByTestId('preset-custom')).toBeInTheDocument();
  });
});

describe('ColorSliders', () => {
  it.each([
    ['hue-slider', '210', { primaryHue: 210, preset: null }],
    ['lightness-slider', '61', { lightness: 61, preset: null }],
    ['chroma-slider', '30', { chroma: 30, preset: null }],
  ] as const)(
    'stores a %s move, and the preset its colours matched lets go',
    (testId, value, moved) => {
      const { saved } = renderThemed(
        <>
          <PresetSwatches variant="dot" />
          <ColorSliders />
        </>,
        { state: coloursOf('blue') }
      );
      expect(screen.getByRole('button', { name: 'Blue' })).toHaveAttribute('aria-pressed', 'true');

      fireEvent.change(screen.getByTestId(testId), { target: { value } });

      expect(screen.getByRole('button', { name: 'Blue' })).toHaveAttribute('aria-pressed', 'false');
      expect(saved).toEqual([expect.objectContaining(moved)]);
    }
  );

  it('omits the hero and quick-picks when asked', () => {
    renderThemed(<ColorSliders showHero={false} showQuickPicks={false} />);

    expect(screen.queryByTestId('color-hero')).not.toBeInTheDocument();
    expect(screen.queryByTestId('hue-quick-picks')).not.toBeInTheDocument();
    expect(screen.getByTestId('hue-slider')).toBeInTheDocument();
    expect(screen.getByTestId('lightness-slider')).toBeInTheDocument();
    expect(screen.getByTestId('chroma-slider')).toBeInTheDocument();
  });

  it('drops the hero and quick-picks entirely in grid layout', () => {
    renderThemed(<ColorSliders layout="grid" />);
    expect(screen.queryByTestId('color-hero')).not.toBeInTheDocument();
    expect(screen.getByTestId('chroma-slider')).toBeInTheDocument();
  });

  it('offsets the selected quick-pick ring against the card ground, not white', () => {
    // `ring-offset-gray-1` names no current scale, so the offset fell back to white on dark.
    // Swatches sit in `<Card variant="subtle">`, whose ground is surface-chrome.
    const { container } = renderThemed(<ColorSliders />, {
      state: { primaryHue: THEME_PRESETS[0].primaryHue },
    });
    expect(container.innerHTML).not.toContain('gray-1');
    expect(container.innerHTML).toContain('ring-offset-surface-chrome');
  });
});

describe('ThemeSlider', () => {
  it('renders a labelled range with a readout and reports numbers', () => {
    const onChange = vi.fn();
    render(
      <ThemeSlider
        id="t"
        label="Hue"
        min={0}
        max={360}
        value={200}
        unit="°"
        onChange={onChange}
        data-testid="t-slider"
        valueTestId="t-value"
      />
    );

    expect(screen.getByTestId('t-value')).toHaveTextContent('200°');
    const input = screen.getByTestId('t-slider') as HTMLInputElement;
    expect(input).toHaveAttribute('type', 'range');
    expect(input).toHaveAttribute('aria-valuetext', '200°');

    // A number, not the raw string — every consumer stores numeric theme state.
    fireEvent.change(input, { target: { value: '201' } });
    expect(onChange).toHaveBeenCalledWith(201);
  });

  it('prefers an explicit valueLabel over the unit-formatted value', () => {
    render(
      <ThemeSlider
        id="r"
        label="Corner radius"
        min={0}
        max={1}
        step={0.25}
        value={0.5}
        valueLabel="0.50rem"
        onChange={vi.fn()}
        valueTestId="r-value"
      />
    );
    expect(screen.getByTestId('r-value')).toHaveTextContent('0.50rem');
  });
});
