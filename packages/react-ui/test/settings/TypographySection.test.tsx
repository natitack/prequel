/** `TypographySection`: the font select; `onLoadFont` is injected and awaited before the commit. */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TypographySection } from '../../src/settings';

import { renderThemed } from './theme-harness';

const mockLoadFont = vi.fn<(id: string) => Promise<void>>();

/** The Base UI compound Select opens by its trigger, then clicks the option by visible label. */
async function pickFont(user: ReturnType<typeof userEvent.setup>, optionName: string) {
  await user.click(screen.getByTestId('font-sans-select'));
  await user.click(await screen.findByRole('option', { name: optionName }));
}

describe('TypographySection', () => {
  beforeEach(() => {
    mockLoadFont.mockReset();
    mockLoadFont.mockResolvedValue(undefined);
  });

  it('renders the Typography heading and font select', () => {
    renderThemed(<TypographySection onLoadFont={mockLoadFont} />);

    expect(screen.getByText('Typography')).toBeInTheDocument();
    expect(screen.getByTestId('font-sans-select')).toBeInTheDocument();
  });

  it('renders every font option once opened', async () => {
    // Assert the exact set, so adding or dropping an option has to change this test.
    const user = userEvent.setup();
    renderThemed(<TypographySection onLoadFont={mockLoadFont} />);

    await user.click(screen.getByTestId('font-sans-select'));
    expect(await screen.findByRole('option', { name: 'IBM Plex Sans' })).toBeInTheDocument();

    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'IBM Plex Sans',
      'System UI',
      'Inter',
      'Geist Sans',
      'JetBrains Mono',
    ]);
  });

  it('reflects the current fontSans on the trigger label', () => {
    renderThemed(<TypographySection onLoadFont={mockLoadFont} />, { state: { fontSans: 'inter' } });

    expect(screen.getByTestId('font-sans-select')).toHaveTextContent('Inter');
  });

  it('commits a picked font only once its face has loaded', async () => {
    const user = userEvent.setup();
    let loaded = (): void => {};
    mockLoadFont.mockReturnValue(
      new Promise<void>((resolve) => {
        loaded = resolve;
      })
    );
    const { saved } = renderThemed(<TypographySection onLoadFont={mockLoadFont} />, {
      state: { fontSans: 'system' },
    });

    await pickFont(user, 'Inter');

    expect(mockLoadFont).toHaveBeenCalledWith('inter');
    expect(screen.getByTestId('font-sans-select')).toHaveTextContent('System UI');
    expect(saved).toEqual([]);

    await act(async () => loaded());

    await waitFor(() => expect(screen.getByTestId('font-sans-select')).toHaveTextContent('Inter'));
    expect(saved.map((state) => state.fontSans)).toEqual(['inter']);
    expect(document.documentElement.style.getPropertyValue('--font-sans')).toContain('Inter');
  });

  it.each([
    ['Geist Sans', 'geist', 'system', 'Geist'],
    ['System UI', 'system', 'inter', 'system-ui'],
  ] as const)('loads and commits %s', async (label, id, from, family) => {
    const user = userEvent.setup();
    const { saved } = renderThemed(<TypographySection onLoadFont={mockLoadFont} />, {
      state: { fontSans: from },
    });

    await pickFont(user, label);

    await waitFor(() => expect(screen.getByTestId('font-sans-select')).toHaveTextContent(label));
    expect(mockLoadFont).toHaveBeenCalledWith(id);
    expect(saved.map((state) => state.fontSans)).toEqual([id]);
    expect(document.documentElement.style.getPropertyValue('--font-sans')).toMatch(
      new RegExp(`^"?${family}`)
    );
  });
});
