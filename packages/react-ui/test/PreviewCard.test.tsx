/**
 * Tests for PreviewCard component
 */
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToStaticMarkup } from 'react-dom/server';
import { PreviewCard, previewCardVariants } from '../src/components/PreviewCard';
import { Z_POPOVER } from '../src/lib/z-index';

function Card(props: Partial<React.ComponentProps<typeof PreviewCard>> = {}) {
  return (
    <PreviewCard href="#fn-1" preview={<p>The note itself.</p>} {...props}>
      1
    </PreviewCard>
  );
}

describe('PreviewCard', () => {
  it('is a real link to its target, with the id and classes it is given', () => {
    render(<Card id="fnref-1" className="text-primary-11" />);
    const link = screen.getByRole('link', { name: '1' });
    expect(link).toHaveAttribute('href', '#fn-1');
    expect(link).toHaveAttribute('id', 'fnref-1');
    expect(link).toHaveClass('text-primary-11');
  });

  it('keeps the preview out of the page until it is asked for', () => {
    render(<Card />);
    expect(screen.queryByText('The note itself.')).not.toBeInTheDocument();
  });

  it('shows the preview on hover', async () => {
    const user = userEvent.setup();
    render(<Card />);
    await user.hover(screen.getByRole('link', { name: '1' }));
    await waitFor(() => expect(screen.getByText('The note itself.')).toBeInTheDocument());
  });

  it('shows the preview on keyboard focus', async () => {
    const user = userEvent.setup();
    render(<Card />);
    await user.tab();
    expect(screen.getByRole('link', { name: '1' })).toHaveFocus();
    await waitFor(() => expect(screen.getByText('The note itself.')).toBeInTheDocument());
  });

  it('draws the card with the overlay surface, above the page', () => {
    render(<Card defaultOpen previewClassName="max-w-md" />);
    const card = document.querySelector('[data-preview-card]') as HTMLElement;
    expect(card).toHaveTextContent('The note itself.');
    expect(card).toHaveClass('shadow-overlay', 'rounded-window', 'max-w-md');
    // On the positioner: the popup is not positioned, so its own would stack nothing.
    expect(card.parentElement?.style.zIndex).toBe(String(Z_POPOVER));
    expect(card.style.zIndex).toBe('');
  });

  it('exports previewCardVariants as a composable CVA function', () => {
    expect(previewCardVariants()).toContain('bg-surface-page');
  });

  it('is the plain link as static markup: no script, no preview', () => {
    const html = renderToStaticMarkup(<Card id="fnref-1" />);
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect(doc.querySelector('a#fnref-1')?.getAttribute('href')).toBe('#fn-1');
    expect(doc.body.textContent).toBe('1');
  });
});
