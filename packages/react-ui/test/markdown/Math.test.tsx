/**
 * The KaTeX island: raw TeX until the lazily imported KaTeX arrives, then
 * KaTeX's markup. The import is held on a gate so the before is observable.
 */
import { describe, it, expect, vi } from 'vitest';
import { act, render, waitFor } from '@testing-library/react';
import { MathFormula } from '../../src/markdown/Math';

const gate = vi.hoisted(() => {
  let open = (): void => {};
  const ready = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { ready, open: () => open() };
});

// Held at the package, so the island's own chunk loads as it ships.
vi.mock('katex', async (importOriginal) => {
  await gate.ready;
  return importOriginal();
});

describe('MathFormula', () => {
  it('shows the raw TeX in <code> until KaTeX has loaded, then KaTeX output', async () => {
    const { container } = render(<MathFormula tex="x^2" display={false} />);
    expect(container.querySelector('code')?.textContent).toBe('x^2');
    expect(container.querySelector('.katex')).toBeNull();

    await act(async () => gate.open());
    await waitFor(() => expect(container.querySelector('.katex')).not.toBeNull());
    expect(container.querySelector('code')).toBeNull();
    expect(container.querySelector('.katex-display')).toBeNull();
  });

  it('renders at once when KaTeX is already loaded', () => {
    const { container } = render(<MathFormula tex="\frac{a}{b}" display />);
    expect(container.querySelector('.katex-display')).not.toBeNull();
    expect(container.querySelector('.mfrac')).not.toBeNull();
  });

  // A run KaTeX holds on one line is sized to the line it is in, so one wider than it wraps.
  it('lets an inline formula wrap inside its line, and leaves a display formula to its box', () => {
    const inline = render(<MathFormula tex="HOME/.local/share/pnpm:" display={false} />);
    const host = inline.container.firstElementChild;
    expect(host?.querySelector('.katex')).not.toBeNull();
    expect(host).toHaveClass('[&_.katex-base]:w-auto!', '[&_.katex-base]:whitespace-normal!');

    const display = render(<MathFormula tex="x^2" display />);
    expect(display.container.firstElementChild?.getAttribute('class')).toBeNull();
  });

  it('renders invalid TeX as KaTeX error text rather than throwing', () => {
    const { container } = render(<MathFormula tex="\frac{a" display={false} />);
    expect(container.querySelector('.katex-error')?.textContent).toBe('\\frac{a');
  });
});
