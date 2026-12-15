/** Tests for `ThemePreview`, its `ComponentShowcase` and `PalettePreview`: rows and primitives. */

import { describe, it, expect } from 'vitest';
import { screen, within } from '@testing-library/react';
import { ThemePreview, PalettePreview, ComponentShowcase } from '../../src/settings';

import { renderThemed } from './theme-harness';

describe('PalettePreview', () => {
  const ROW_LABELS = [
    'primary',
    'neutral',
    'destructive',
    'warning',
    'info',
    'yellow',
    'chart',
  ] as const;

  it('renders all 7 palette rows with their labels', () => {
    renderThemed(<PalettePreview />);

    for (const label of ROW_LABELS) {
      expect(screen.getByTestId(`palette-row-${label}`)).toBeInTheDocument();
      // The textual label appears once per row header.
      const row = screen.getByTestId(`palette-row-${label}`);
      expect(within(row).getByText(label)).toBeInTheDocument();
    }
    expect(ROW_LABELS).toHaveLength(7);
  });

  it.each(ROW_LABELS)('row "%s" renders 12 step cells', (label) => {
    renderThemed(<PalettePreview />);
    const row = screen.getByTestId(`palette-row-${label}`);
    for (let i = 1; i <= 12; i++) {
      expect(within(row).getByTestId(`palette-row-${label}-step-${i}`)).toBeInTheDocument();
    }
  });

  it('named rows (non-chart) use CSS variables for background colors', () => {
    renderThemed(<PalettePreview />);

    // Read the raw `style` attribute: happy-dom drops `var(...)` from `toHaveStyle` lookups,
    // but the literal declaration is still in the attribute on every environment.
    const step3 = screen.getByTestId('palette-row-primary-step-3');
    expect(step3.getAttribute('style') ?? '').toContain('background-color: var(--primary-3)');
    const neutral9 = screen.getByTestId('palette-row-neutral-step-9');
    expect(neutral9.getAttribute('style') ?? '').toContain('background-color: var(--neutral-9)');
    const destructive11 = screen.getByTestId('palette-row-destructive-step-11');
    expect(destructive11.getAttribute('style') ?? '').toContain(
      'background-color: var(--destructive-11)'
    );
  });

  it('chart row uses resolved hex values (not CSS vars)', () => {
    renderThemed(<PalettePreview />);

    const chart5 = screen.getByTestId('palette-row-chart-step-5');
    // Chart row swatches are computed hex codes, not CSS-var references.
    const bg = (chart5.getAttribute('style') ?? '').toLowerCase();
    expect(bg).toContain('background-color');
    expect(bg).not.toContain('var(--');
  });
});

describe('ComponentShowcase', () => {
  it('renders typography scale (h1/h2/h3/body/small)', () => {
    renderThemed(<ComponentShowcase />);

    expect(screen.getByRole('heading', { level: 1, name: 'Heading 1' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Heading 2' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Heading 3' })).toBeInTheDocument();
    expect(screen.getByText(/Body text/)).toBeInTheDocument();
    expect(screen.getByText('Small caption text.')).toBeInTheDocument();
  });

  it('renders three Buttons (primary, secondary, destructive)', () => {
    renderThemed(<ComponentShowcase />);

    const showcase = screen.getByTestId('showcase-buttons');
    expect(within(showcase).getByRole('button', { name: 'Primary' })).toBeInTheDocument();
    expect(within(showcase).getByRole('button', { name: 'Secondary' })).toBeInTheDocument();
    expect(within(showcase).getByRole('button', { name: 'Destructive' })).toBeInTheDocument();
  });

  it('renders an Input', () => {
    renderThemed(<ComponentShowcase />);

    expect(screen.getByPlaceholderText('Type to preview focus ring')).toBeInTheDocument();
  });

  it('renders a Checkbox and a Switch', () => {
    renderThemed(<ComponentShowcase />);

    expect(screen.getByRole('checkbox')).toBeInTheDocument();
    expect(screen.getByRole('switch')).toBeInTheDocument();
  });

  it('renders a Tabs composite with two tabs', () => {
    renderThemed(<ComponentShowcase />);

    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(2);
    expect(tabs[0]).toHaveTextContent('Overview');
    expect(tabs[1]).toHaveTextContent('Details');
  });

  it('renders a Dialog trigger', () => {
    renderThemed(<ComponentShowcase />);

    expect(screen.getByTestId('showcase-dialog-trigger')).toBeInTheDocument();
  });
});

describe('ThemePreview (full card)', () => {
  it('renders the Preview heading, ComponentShowcase, and PalettePreview', () => {
    renderThemed(<ThemePreview />);

    expect(screen.getByText('Preview')).toBeInTheDocument();
    expect(screen.getByTestId('component-showcase')).toBeInTheDocument();
    expect(screen.getByTestId('palette-preview')).toBeInTheDocument();
  });
});
