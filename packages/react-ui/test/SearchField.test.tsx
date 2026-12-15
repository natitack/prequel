/**
 * Tests for SearchField.
 */
import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SearchField } from '../src/components/SearchField';

function Harness({ onKeyDown }: { onKeyDown?: () => void }) {
  const [query, setQuery] = useState('');
  return (
    // The wrapper stands in for a drawer that closes on Escape.
    <div onKeyDown={(event) => event.key === 'Escape' && onKeyDown?.()}>
      <SearchField label="Filter conversations" value={query} onValueChange={setQuery} />
    </div>
  );
}

describe('SearchField', () => {
  it('is a searchbox named by its label, which is its placeholder too', () => {
    render(<Harness />);
    const field = screen.getByRole('searchbox', { name: 'Filter conversations' });
    expect(field).toHaveAttribute('placeholder', 'Filter conversations');
    expect(field).toHaveAttribute('autocomplete', 'off');
  });

  it('offers a clear button only once something is typed, and clearing keeps focus', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const field = screen.getByRole('searchbox');
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();

    await user.type(field, 'bread');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));

    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
  });

  it('clears on Escape, and lets Escape through once it is empty', async () => {
    const user = userEvent.setup();
    const outer = vi.fn();
    render(<Harness onKeyDown={outer} />);
    const field = screen.getByRole('searchbox');

    await user.type(field, 'rye{Escape}');
    expect(field).toHaveValue('');
    expect(outer).not.toHaveBeenCalled();

    await user.keyboard('{Escape}');
    expect(outer).toHaveBeenCalledOnce();
  });

  it('shows no clear button while disabled', () => {
    render(<SearchField label="Zones" value="Europe" onValueChange={() => {}} disabled />);
    expect(screen.getByRole('searchbox')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
  });
});
