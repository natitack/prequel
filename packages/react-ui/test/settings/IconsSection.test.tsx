/** `IconsSection`: the disabled single-option select, over a real `ThemeProvider`. */

import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IconsSection } from '../../src/settings';

import { renderThemed } from './theme-harness';

describe('IconsSection', () => {
  it('renders the Icons heading and icon-set select', () => {
    renderThemed(<IconsSection />);

    expect(screen.getByText('Icons')).toBeInTheDocument();
    expect(screen.getByTestId('icon-set-select')).toBeInTheDocument();
  });

  it('shows "Lucide" as the selected icon set', () => {
    renderThemed(<IconsSection />);

    // Disabled compound Select: the closed trigger surfaces its label via the
    // `items` map (there is only one icon set, so there is no listbox to open).
    expect(screen.getByTestId('icon-set-select')).toHaveTextContent('Lucide');
  });

  it('reflects the current iconSet on the trigger label', () => {
    renderThemed(<IconsSection />, { state: { iconSet: 'lucide' } });

    expect(screen.getByTestId('icon-set-select')).toHaveTextContent('Lucide');
  });

  it('is disabled (no choice to make)', () => {
    renderThemed(<IconsSection />);

    expect(screen.getByTestId('icon-set-select')).toBeDisabled();
  });

  it('explains that other icon sets are not planned', () => {
    renderThemed(<IconsSection />);

    expect(
      screen.getByText(/Lucide ships today\. Additional icon sets are not currently planned\./i)
    ).toBeInTheDocument();
  });

  it('does not render a reset button by default', () => {
    renderThemed(<IconsSection />);

    expect(screen.queryByTestId('icons-reset')).not.toBeInTheDocument();
  });

  it('renders a reset button when showReset + onReset are provided and fires it on click', async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();
    renderThemed(<IconsSection showReset onReset={onReset} />);

    const resetBtn = screen.getByTestId('icons-reset');
    expect(resetBtn).toBeInTheDocument();
    await user.click(resetBtn);
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
