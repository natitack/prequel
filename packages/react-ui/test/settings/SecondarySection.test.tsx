/** `SecondarySection`: the guard against semantic-hue collisions, over a real `ThemeProvider`. */

import { describe, it, expect } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { SecondarySection } from '../../src/settings';
import { checkHueCollision } from '../../src/theme';

import { renderThemed } from './theme-harness';

/** A primary ('blue') where no harmony preset clears, which is why Custom exists. */
const COLLIDING_PRIMARY = 263;
/** The green preset's primary, whose triadic rotation 269 is clear. */
const CLEAR_PRIMARY = 149;

describe('SecondarySection', () => {
  it('shows only the source picker when the secondary is off', () => {
    renderThemed(<SecondarySection />, { state: { secondarySource: 'off' } });

    expect(screen.getByText('Secondary accent')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Off' })).toBeInTheDocument();
    // An off secondary has no hue, so nothing downstream is shown.
    expect(screen.queryByTestId('secondary-harmony-presets')).not.toBeInTheDocument();
    expect(screen.queryByTestId('secondary-custom')).not.toBeInTheDocument();
    expect(screen.queryByText('Chart 2 follows this hue.')).not.toBeInTheDocument();
  });

  it('switches the source to Harmony, which then lists its presets', () => {
    const { saved } = renderThemed(<SecondarySection />, { state: { secondarySource: 'off' } });

    fireEvent.click(screen.getByRole('button', { name: 'Harmony' }));

    expect(screen.getByTestId('secondary-harmony-presets')).toBeInTheDocument();
    expect(screen.getByText('Chart 2 follows this hue.')).toBeInTheDocument();
    expect(saved.map((state) => state.secondarySource)).toEqual(['harmony']);
  });

  it('lists each preset with its resulting hue, flagging the tight ones', () => {
    renderThemed(<SecondarySection />, {
      state: { secondarySource: 'harmony', primaryHue: CLEAR_PRIMARY },
    });

    // 149 + 120 = 269, clear. 149 + 90 = 239, 19 degrees from info.
    expect(screen.getByText('269°')).toBeInTheDocument();
    expect(screen.getByText('239° tight')).toBeInTheDocument();
  });

  it('warns when NO preset clears, which is what makes Custom mandatory', () => {
    renderThemed(<SecondarySection />, {
      state: { secondarySource: 'harmony', primaryHue: COLLIDING_PRIMARY },
    });

    expect(screen.getByText(/No harmony preset is clear of a semantic scale/)).toBeInTheDocument();
  });

  it('does not warn at a primary where presets are fine', () => {
    renderThemed(<SecondarySection />, {
      state: { secondarySource: 'harmony', primaryHue: CLEAR_PRIMARY, harmony: 'triadic' },
    });

    expect(
      screen.queryByText(/No harmony preset is clear of a semantic scale/)
    ).not.toBeInTheDocument();
  });

  it('surfaces the active collision and offers a hue that clears', () => {
    const { saved } = renderThemed(<SecondarySection />, {
      state: {
        secondarySource: 'custom',
        secondaryHue: 23, // 13 degrees from error at primary 263
        primaryHue: COLLIDING_PRIMARY,
      },
    });

    expect(screen.getByText(/from the error scale/)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('secondary-use-suggestion'));

    expect(screen.queryByText(/from the error scale/)).not.toBeInTheDocument();
    expect(saved).toHaveLength(1);
    const [taken] = saved;
    expect(taken?.secondarySource).toBe('custom');
    expect(screen.getByText(`${taken?.secondaryHue}°`)).toBeInTheDocument();
    // The suggestion must itself clear: a `typeof number` check would accept the colliding hue.
    // The verdict depends on harmony: a suggestion that clears under triadic can sit on
    // another preset's surviving chart rotation.
    expect(checkHueCollision(taken?.secondaryHue ?? 23, COLLIDING_PRIMARY, 'triadic').ok).toBe(
      true
    );
  });

  it('seeds a hue when Custom is chosen, so the secondary is not silently off', () => {
    // Without the seed, `secondaryHue` stays null and the secondary is still off.
    const { saved } = renderThemed(<SecondarySection />, {
      state: { secondarySource: 'off', primaryHue: CLEAR_PRIMARY, harmony: 'triadic' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Custom' }));

    expect(screen.getByTestId('secondary-hue-slider')).toHaveValue('269');
    expect(saved).toEqual([
      expect.objectContaining({ secondarySource: 'custom', secondaryHue: 269 }),
    ]);
  });

  it('keeps an existing custom hue when re-selecting Custom', () => {
    const { saved } = renderThemed(<SecondarySection />, {
      state: { secondarySource: 'harmony', secondaryHue: 320, primaryHue: COLLIDING_PRIMARY },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Custom' }));

    expect(screen.getByTestId('secondary-hue-slider')).toHaveValue('320');
    expect(saved).toEqual([
      expect.objectContaining({ secondarySource: 'custom', secondaryHue: 320 }),
    ]);
  });

  it('clears the pasted colour when the hue moves by another route', () => {
    const { saved } = renderThemed(<SecondarySection />, {
      state: { secondarySource: 'custom', secondaryHue: 320, primaryHue: COLLIDING_PRIMARY },
    });

    const input = screen.getByTestId('secondary-color-input');
    fireEvent.change(input, { target: { value: '#c94f9a' } });
    expect(input).toHaveValue('#c94f9a');

    // Moving the slider makes that text name a colour no longer in effect.
    fireEvent.change(screen.getByTestId('secondary-hue-slider'), { target: { value: '200' } });
    expect(input).toHaveValue('');
    expect(saved.at(-1)?.secondaryHue).toBe(200);
  });

  it('shows no collision warning for a hue that clears', () => {
    renderThemed(<SecondarySection />, {
      state: { secondarySource: 'custom', secondaryHue: 320, primaryHue: COLLIDING_PRIMARY },
    });

    expect(screen.queryByTestId('secondary-use-suggestion')).not.toBeInTheDocument();
  });

  it('parses a pasted colour and takes only its hue', () => {
    const { saved } = renderThemed(<SecondarySection />, {
      state: { secondarySource: 'custom', secondaryHue: 320, primaryHue: COLLIDING_PRIMARY },
    });

    fireEvent.change(screen.getByTestId('secondary-color-input'), {
      target: { value: '#c94f9a' },
    });

    expect(screen.getByTestId('secondary-hue-slider')).toHaveValue('346');
    // Only the hue is taken from the pasted color; L and C stay the primary's.
    expect(saved).toEqual([
      expect.objectContaining({
        secondarySource: 'custom',
        secondaryHue: 346,
        secondaryLightness: null,
        secondaryChroma: null,
      }),
    ]);
  });

  it('marks an unparseable colour invalid instead of committing it', () => {
    const { saved } = renderThemed(<SecondarySection />, {
      state: { secondarySource: 'custom', secondaryHue: 320, primaryHue: COLLIDING_PRIMARY },
    });

    const input = screen.getByTestId('secondary-color-input');
    fireEvent.change(input, { target: { value: 'burnt sienna' } });

    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('secondary-hue-slider')).toHaveValue('320');
    expect(saved).toEqual([]);
  });

  it('reports the AA contrast of the solid secondary-9 fill', () => {
    renderThemed(<SecondarySection />, {
      state: { secondarySource: 'custom', secondaryHue: 320, primaryHue: COLLIDING_PRIMARY },
    });

    expect(screen.getByText('Contrast on secondary-9')).toBeInTheDocument();
    expect(screen.getByText('AA')).toBeInTheDocument();
  });

  it('seeds L and C when the lock is released, or the toggle is inert', () => {
    // Unlocking unseeded changes nothing: the overrides fall back to the primary's L/C.
    const { saved } = renderThemed(<SecondarySection />, {
      state: {
        secondarySource: 'custom',
        secondaryHue: 320,
        secondaryLock: true,
        lightness: 59,
        chroma: 19,
      },
    });

    fireEvent.click(screen.getByRole('checkbox'));

    expect(screen.getByTestId('secondary-lightness-slider')).toHaveValue('59');
    expect(screen.getByTestId('secondary-chroma-slider')).toHaveValue('19');
    expect(saved).toEqual([
      expect.objectContaining({
        secondaryLock: false,
        secondaryLightness: 59,
        secondaryChroma: 19,
      }),
    ]);
  });

  it('clears L and C when the lock is re-applied, so nothing stale persists', () => {
    const { saved } = renderThemed(<SecondarySection />, {
      state: {
        secondarySource: 'custom',
        secondaryHue: 320,
        secondaryLock: false,
        secondaryLightness: 64,
        secondaryChroma: 22,
      },
    });
    expect(screen.getByTestId('secondary-unlocked-sliders')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox'));

    expect(screen.queryByTestId('secondary-unlocked-sliders')).not.toBeInTheDocument();
    expect(saved).toEqual([
      expect.objectContaining({
        secondaryLock: true,
        secondaryLightness: null,
        secondaryChroma: null,
      }),
    ]);
  });

  it('shows the L/C sliders only while unlocked, bounded by the tolerance', () => {
    const { unmount } = renderThemed(<SecondarySection />, {
      state: { secondarySource: 'custom', secondaryHue: 320, secondaryLock: true },
    });
    expect(screen.queryByTestId('secondary-unlocked-sliders')).not.toBeInTheDocument();
    unmount();

    renderThemed(<SecondarySection />, {
      state: {
        secondarySource: 'custom',
        secondaryHue: 320,
        secondaryLock: false,
        secondaryLightness: 59,
        secondaryChroma: 19,
        lightness: 59,
        chroma: 19,
      },
    });

    const l = screen.getByTestId('secondary-lightness-slider');
    expect(l).toHaveAttribute('min', '51'); // 59 - 8
    expect(l).toHaveAttribute('max', '67'); // 59 + 8
    const c = screen.getByTestId('secondary-chroma-slider');
    expect(c).toHaveAttribute('min', '13'); // 19 - 6
    expect(c).toHaveAttribute('max', '25'); // 19 + 6
  });
});
