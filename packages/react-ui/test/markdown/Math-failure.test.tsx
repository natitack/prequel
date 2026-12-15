/**
 * What the KaTeX island does when KaTeX itself fails: a refused import, and a
 * renderer that throws. Either way the reader keeps the raw TeX.
 */
import { describe, it, expect, vi } from 'vitest';
import { act, render, waitFor } from '@testing-library/react';
import { MathFormula } from '../../src/markdown/Math';

const state = vi.hoisted(() => ({ refuse: true, imports: 0 }));

vi.mock('katex', () => {
  state.imports++;
  if (state.refuse) throw new Error('chunk failed to load');
  return {
    default: {
      renderToString: () => {
        throw new Error('renderer failed');
      },
    },
  };
});

describe('MathFormula when KaTeX fails', () => {
  it('keeps the raw TeX when the import is refused, and retries on the next formula', async () => {
    const first = render(<MathFormula tex="x^2" display={false} />);
    await waitFor(() => expect(state.imports).toBe(1));
    await act(async () => {});
    expect(first.container.querySelector('code')?.textContent).toBe('x^2');
    first.unmount();

    // The runner keeps a failed module failed; a fresh registry reaches the package again.
    state.refuse = false;
    vi.resetModules();
    const { container } = render(<MathFormula tex="y^2" display />);
    await waitFor(() => expect(state.imports).toBe(2));
    await act(async () => {});
    // The renderer throws too, so the TeX stays as it is.
    expect(container.querySelector('code')?.textContent).toBe('y^2');
    expect(container.innerHTML).not.toContain('katex');
  });
});
