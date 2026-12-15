import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SkipLink } from '../src/components/SkipLink';

describe('SkipLink', () => {
  it('links to the main region by default', () => {
    render(<SkipLink />);
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main');
  });

  it('follows targetId and its own wording', () => {
    render(<SkipLink targetId="thread">Skip to conversation</SkipLink>);
    expect(screen.getByRole('link', { name: 'Skip to conversation' })).toHaveAttribute(
      'href',
      '#thread'
    );
  });

  it('is the first Tab stop, at full size and off screen until focused', async () => {
    const user = userEvent.setup();
    render(
      <>
        <SkipLink />
        <button type="button">Next</button>
      </>
    );
    const link = screen.getByRole('link');
    await user.tab();
    expect(link).toHaveFocus();
    expect(link).toHaveClass('min-h-11', '-translate-y-[200%]', 'focus:translate-y-0');
    expect(link).not.toHaveClass('sr-only');
  });
});
