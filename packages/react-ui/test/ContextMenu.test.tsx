/**
 * Tests for ContextMenu: Base UI's context menu, holding `Menu`'s own items.
 */
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ContextMenu } from '../src/components/ContextMenu';
import { Menu, menuItemVariants } from '../src/components/Menu';
import { Z_LISTBOX } from '../src/lib/z-index';
import { installPortalRoot } from '../src/test-setup';

installPortalRoot();

function Area({ onRename = vi.fn(), onDelete = vi.fn() }) {
  return (
    <ContextMenu>
      <ContextMenu.Trigger aria-label="Area">area</ContextMenu.Trigger>
      <ContextMenu.Content>
        <Menu.Item onClick={onRename}>Rename</Menu.Item>
        <Menu.Separator />
        <Menu.Item tone="danger" onClick={onDelete}>
          Delete
        </Menu.Item>
      </ContextMenu.Content>
    </ContextMenu>
  );
}

describe('ContextMenu', () => {
  it('draws nothing of its menu until the area is right-clicked', () => {
    render(<Area />);
    expect(screen.getByText('area')).toBeInTheDocument();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('opens on a right-click with Menu’s own items, in the overlay layer', async () => {
    render(<Area />);
    fireEvent.contextMenu(screen.getByText('area'), { clientX: 10, clientY: 10 });
    const rename = await screen.findByRole('menuitem', { name: 'Rename' });
    expect(rename.className).toContain(menuItemVariants().split(' ')[0]);
    const layer = screen.getByRole('menu').parentElement;
    expect(layer?.style.zIndex).toBe(String(Z_LISTBOX));
    expect(screen.getByRole('separator')).toBeInTheDocument();
  });

  it('runs an item and closes', async () => {
    const onRename = vi.fn();
    render(<Area onRename={onRename} />);
    fireEvent.contextMenu(screen.getByText('area'));
    await userEvent.setup().click(await screen.findByRole('menuitem', { name: 'Rename' }));
    expect(onRename).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('draws a danger item in the danger tone', async () => {
    render(<Area />);
    fireEvent.contextMenu(screen.getByText('area'));
    const remove = await screen.findByRole('menuitem', { name: 'Delete' });
    expect(remove.className).toContain('text-destructive-11');
  });

  it('closes on Escape', async () => {
    render(<Area />);
    fireEvent.contextMenu(screen.getByText('area'));
    await screen.findByRole('menu');
    await userEvent.setup().keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
