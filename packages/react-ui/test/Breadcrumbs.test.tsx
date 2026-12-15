import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Breadcrumbs } from '../src';

const items = (...labels: string[]) => labels.map((label) => ({ id: label, label }));

describe('Breadcrumbs', () => {
  it('makes each step above the last a button, and says the last is where this is', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <Breadcrumbs items={items('Files', 'kawaii', 'png')} onSelect={onSelect} label="Folder" />
    );
    const nav = screen.getByRole('navigation', { name: 'Folder' });
    expect(within(nav).getByText('png').getAttribute('aria-current')).toBe('page');
    expect(within(nav).queryByRole('button', { name: 'png' })).toBeNull();

    await user.click(within(nav).getByRole('button', { name: 'kawaii' }));
    expect(onSelect).toHaveBeenCalledWith('kawaii');
  });

  it('folds the middle into a menu past what fits, keeping the top and the place', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Breadcrumbs items={items('Files', 'a', 'b', 'c', 'd')} onSelect={onSelect} />);
    expect(screen.getByRole('button', { name: 'Files' })).toBeTruthy();
    expect(screen.getByText('d').getAttribute('aria-current')).toBe('page');
    expect(screen.queryByRole('button', { name: 'b' })).toBeNull();

    await user.click(screen.getByRole('button', { name: '3 more' }));
    await user.click(await screen.findByRole('menuitem', { name: 'b' }));
    expect(onSelect).toHaveBeenCalledWith('b');
  });

  it('draws a single step as where this is', () => {
    render(<Breadcrumbs items={items('Files')} onSelect={() => undefined} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Files').getAttribute('aria-current')).toBe('page');
  });
});
