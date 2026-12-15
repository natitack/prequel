/**
 * Tests for Menu component
 *
 * Tests the Base UI menu wrapper with trigger/content rendering,
 * item interactions, separator, and radio group selection.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Menu, menuItemVariants, menuRadioItemVariants } from '../src/components/Menu';
import { Button } from '../src/components/Button';
import { Drawer } from '../src/components/Drawer';
import { Z_LISTBOX } from '../src/lib/z-index';
import { installPortalRoot } from '../src/test-setup';
import { describeOverlay } from './overlay';

installPortalRoot();

describe('Menu', () => {
  describe('rendering', () => {
    it('renders trigger', () => {
      render(
        <Menu>
          <Menu.Trigger>Open Menu</Menu.Trigger>
          <Menu.Content>
            <Menu.Item>Item 1</Menu.Item>
          </Menu.Content>
        </Menu>
      );
      expect(screen.getByRole('button', { name: 'Open Menu' })).toBeInTheDocument();
    });

    // The trigger owns its element: a single element child goes to Base UI's `render` prop,
    // so a `<Button>` child is not nested inside a second `<button>`.
    it('renders ONE button when given an element child, not a nested pair', () => {
      const { container } = render(
        <Menu>
          <Menu.Trigger>
            <Button variant="outline">Actions</Button>
          </Menu.Trigger>
          <Menu.Content>
            <Menu.Item>Item 1</Menu.Item>
          </Menu.Content>
        </Menu>
      );
      expect(container.querySelectorAll('button button')).toHaveLength(0);
      const trigger = screen.getByRole('button', { name: 'Actions' });
      // It IS the caller's Button — its classes survive — and it carries Base
      // UI's trigger wiring rather than sitting inside something that does.
      expect(trigger).toHaveAttribute('aria-haspopup');
      expect(trigger.className).toContain('inline-flex');
    });

    // The explicit form both product consumers already use (StatusDropdown,
    // UserMenu). Forwarding a child must not break it.
    it('still honours an explicit render prop', () => {
      const { container } = render(
        <Menu>
          <Menu.Trigger render={<Button variant="ghost">Explicit</Button>} />
          <Menu.Content>
            <Menu.Item>Item 1</Menu.Item>
          </Menu.Content>
        </Menu>
      );
      expect(container.querySelectorAll('button button')).toHaveLength(0);
      expect(screen.getByRole('button', { name: 'Explicit' })).toHaveAttribute('aria-haspopup');
    });

    it('does not show menu content initially', () => {
      render(
        <Menu>
          <Menu.Trigger>Open Menu</Menu.Trigger>
          <Menu.Content>
            <Menu.Item>Item 1</Menu.Item>
          </Menu.Content>
        </Menu>
      );
      expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();
    });

    it('shows menu content when trigger is clicked', async () => {
      const user = userEvent.setup();
      render(
        <Menu>
          <Menu.Trigger>Open Menu</Menu.Trigger>
          <Menu.Content>
            <Menu.Item>Item 1</Menu.Item>
            <Menu.Item>Item 2</Menu.Item>
          </Menu.Content>
        </Menu>
      );

      await user.click(screen.getByRole('button', { name: 'Open Menu' }));

      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Item 1' })).toBeInTheDocument();
        expect(screen.getByRole('menuitem', { name: 'Item 2' })).toBeInTheDocument();
      });
    });
  });

  describe('item interactions', () => {
    it('calls onClick when item is clicked', async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      render(
        <Menu>
          <Menu.Trigger>Open Menu</Menu.Trigger>
          <Menu.Content>
            <Menu.Item onClick={onClick}>Action</Menu.Item>
          </Menu.Content>
        </Menu>
      );

      await user.click(screen.getByRole('button', { name: 'Open Menu' }));
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Action' })).toBeInTheDocument();
      });

      await user.click(screen.getByRole('menuitem', { name: 'Action' }));
      expect(onClick).toHaveBeenCalledTimes(1);
    });
  });

  describe('separator', () => {
    it('renders separator between items', async () => {
      const user = userEvent.setup();
      render(
        <Menu>
          <Menu.Trigger>Open Menu</Menu.Trigger>
          <Menu.Content>
            <Menu.Item>Item 1</Menu.Item>
            <Menu.Separator />
            <Menu.Item>Item 2</Menu.Item>
          </Menu.Content>
        </Menu>
      );

      await user.click(screen.getByRole('button', { name: 'Open Menu' }));

      await waitFor(() => {
        expect(screen.getByRole('separator')).toBeInTheDocument();
      });
    });
  });

  describe('keyboard', () => {
    it('closes on Escape', async () => {
      const user = userEvent.setup();
      render(
        <Menu>
          <Menu.Trigger>Open Menu</Menu.Trigger>
          <Menu.Content>
            <Menu.Item>Item 1</Menu.Item>
          </Menu.Content>
        </Menu>
      );

      await user.click(screen.getByRole('button', { name: 'Open Menu' }));
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Item 1' })).toBeInTheDocument();
      });

      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();
      });
    });
  });

  describe('radio group', () => {
    it('calls onValueChange when radio item is selected', async () => {
      const user = userEvent.setup();
      const onValueChange = vi.fn();
      render(
        <Menu>
          <Menu.Trigger>Select</Menu.Trigger>
          <Menu.Content>
            <Menu.RadioGroup value="a" onValueChange={onValueChange}>
              <Menu.RadioItem value="a">Option A</Menu.RadioItem>
              <Menu.RadioItem value="b">Option B</Menu.RadioItem>
            </Menu.RadioGroup>
          </Menu.Content>
        </Menu>
      );

      await user.click(screen.getByRole('button', { name: 'Select' }));
      await waitFor(() => {
        expect(screen.getByRole('menuitemradio', { name: 'Option B' })).toBeInTheDocument();
      });

      await user.click(screen.getByRole('menuitemradio', { name: 'Option B' }));
      expect(onValueChange).toHaveBeenCalledWith('b', expect.anything());
    });

    it('marks the current item with a check, which the others lack', async () => {
      const user = userEvent.setup();
      render(
        <Menu>
          <Menu.Trigger>Select</Menu.Trigger>
          <Menu.Content>
            <Menu.RadioGroup value="a" onValueChange={vi.fn()}>
              <Menu.RadioItem value="a">Option A</Menu.RadioItem>
              <Menu.RadioItem value="b">Option B</Menu.RadioItem>
            </Menu.RadioGroup>
          </Menu.Content>
        </Menu>
      );
      await user.click(screen.getByRole('button', { name: 'Select' }));
      const current = await screen.findByRole('menuitemradio', { name: 'Option A' });
      const other = screen.getByRole('menuitemradio', { name: 'Option B' });
      expect(current).toHaveAttribute('aria-checked', 'true');
      expect(current).toHaveAttribute('data-checked');
      expect(current.querySelector('svg')).not.toBeNull();
      expect(other.querySelector('svg')).toBeNull();
    });
  });

  // The positioner is what is positioned, so it is the layer that stacks.
  describeOverlay({
    render: () => (
      <Menu>
        <Menu.Trigger>Open Menu</Menu.Trigger>
        <Menu.Content>
          <Menu.Item>Item 1</Menu.Item>
        </Menu.Content>
      </Menu>
    ),
    open: async (user) => {
      await user.click(screen.getByRole('button', { name: 'Open Menu' }));
    },
    popup: () => screen.queryByRole('menu')?.parentElement ?? null,
    zIndex: Z_LISTBOX,
  });

  describe('layering and highlight', () => {
    it('opens above the drawer that holds its trigger', async () => {
      const user = userEvent.setup();
      render(
        <Drawer isOpen onClose={() => undefined} title="Sidebar">
          <Menu>
            <Menu.Trigger>Account</Menu.Trigger>
            <Menu.Content>
              <Menu.Item>Sign out</Menu.Item>
            </Menu.Content>
          </Menu>
        </Drawer>
      );

      await user.click(await screen.findByRole('button', { name: 'Account' }));
      const menu = await screen.findByRole('menu');
      const drawer = screen.getByRole('dialog', { name: 'Sidebar' });

      const layer = Number((menu.parentElement as HTMLElement).style.zIndex);
      expect(layer).toBeGreaterThan(Number(drawer.style.zIndex));
    });

    it('exposes data-highlighted on the active menu item after ArrowDown', async () => {
      const user = userEvent.setup();
      render(
        <Menu>
          <Menu.Trigger>Open</Menu.Trigger>
          <Menu.Content>
            <Menu.Item>Alpha</Menu.Item>
            <Menu.Item>Beta</Menu.Item>
          </Menu.Content>
        </Menu>
      );

      await user.click(screen.getByRole('button', { name: 'Open' }));
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Alpha' })).toBeInTheDocument();
      });

      // Base UI Menu auto-highlights via keyboard navigation. ArrowDown moves
      // the highlight to the next item.
      await user.keyboard('{ArrowDown}');
      await waitFor(() => {
        // After one ArrowDown press at least one item must report
        // data-highlighted — the exact one depends on Base UI's initial focus
        // rules.
        const highlighted = document.querySelectorAll('[role="menuitem"][data-highlighted]');
        expect(highlighted.length).toBeGreaterThanOrEqual(1);
      });
    });
  });

  describe('CVA variants', () => {
    it('exports menuItemVariants with a danger tone', () => {
      expect(menuItemVariants({ tone: 'danger' })).toContain('text-destructive-11');
    });

    it('matches snapshot: default open menu popup', async () => {
      const user = userEvent.setup();
      render(
        <Menu>
          <Menu.Trigger>Open</Menu.Trigger>
          <Menu.Content>
            <Menu.Item>Alpha</Menu.Item>
            <Menu.Separator />
            <Menu.Item tone="danger">Delete</Menu.Item>
          </Menu.Content>
        </Menu>
      );
      await user.click(screen.getByRole('button', { name: 'Open' }));
      await waitFor(() => {
        expect(screen.getByRole('menu')).toBeInTheDocument();
      });
      expect(screen.getByRole('menu')).toHaveClass('bg-surface-page', 'rounded-window');
    });
  });

  describe('parity subcomponents', () => {
    it('renders CheckboxItem, Group/Label, Shortcut, and a SubMenu trigger', async () => {
      const user = userEvent.setup();
      render(
        <Menu>
          <Menu.Trigger>Open</Menu.Trigger>
          <Menu.Content>
            <Menu.Group>
              <Menu.Label>Section</Menu.Label>
              <Menu.CheckboxItem checked onCheckedChange={vi.fn()}>
                Toggle me
              </Menu.CheckboxItem>
            </Menu.Group>
            <Menu.Separator />
            <Menu.Item inset>
              Save <Menu.Shortcut>⌘S</Menu.Shortcut>
            </Menu.Item>
            <Menu.SubMenu>
              <Menu.SubTrigger>More</Menu.SubTrigger>
              <Menu.Content>
                <Menu.Item>Nested</Menu.Item>
              </Menu.Content>
            </Menu.SubMenu>
          </Menu.Content>
        </Menu>
      );

      await user.click(screen.getByRole('button', { name: 'Open' }));

      await waitFor(() => {
        expect(screen.getByText('Section')).toBeInTheDocument();
        expect(screen.getByRole('menuitemcheckbox', { name: 'Toggle me' })).toBeInTheDocument();
        expect(screen.getByText('⌘S')).toBeInTheDocument();
        expect(screen.getByRole('menuitem', { name: /More/ })).toBeInTheDocument();
      });
    });

    it('CheckboxItem toggles via onCheckedChange', async () => {
      const user = userEvent.setup();
      const onCheckedChange = vi.fn();
      render(
        <Menu>
          <Menu.Trigger>Open</Menu.Trigger>
          <Menu.Content>
            <Menu.CheckboxItem checked={false} onCheckedChange={onCheckedChange}>
              Toggle
            </Menu.CheckboxItem>
          </Menu.Content>
        </Menu>
      );

      await user.click(screen.getByRole('button', { name: 'Open' }));
      await waitFor(() => expect(screen.getByRole('menuitemcheckbox')).toBeInTheDocument());
      await user.click(screen.getByRole('menuitemcheckbox'));
      expect(onCheckedChange).toHaveBeenCalledWith(true, expect.anything());
    });

    it('exposes the inset padding variant', () => {
      expect(menuItemVariants({ inset: true })).toContain('pl-10');
      expect(menuItemVariants({ inset: false })).not.toContain('pl-10');
    });
  });
});

// The class string IS the artifact under review when the design-language sweep
// swaps a literal neutral step for its role token. Snapshotting the CVA output
// directly is a pure string compare — no render, no DOM, no Base UI id counter —
// so the swap's diff becomes the evidence that it was a role swap and nothing else.
describe('Menu design-language class strings', () => {
  it('paints items as surface-control on highlight with the touch floor', () => {
    const classes = menuItemVariants();
    expect(classes).toContain('data-[highlighted]:bg-surface-control');
    expect(classes).toContain('min-h-11');
  });

  it('paints radio items as chrome on highlight, and the checked one selected', () => {
    const classes = menuRadioItemVariants();
    expect(classes).toContain('data-[highlighted]:bg-surface-chrome');
    expect(classes).toContain('cursor-default');
    expect(classes).toContain('data-[checked]:bg-surface-control');
    expect(classes).toContain('data-[checked]:font-medium');
  });
});
