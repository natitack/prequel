/**
 * Tests for SidebarShell. The global matchMedia mock reports `false`, so the drawer branch runs.
 * The rail branch is only reachable with a stub.
 */
import { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PaneToggle } from '../src/components/PaneToggle';
import {
  SidebarShell,
  sidebarShellVariants,
  useSidebarRailShown,
} from '../src/components/SidebarShell';
import { installMatchMedia } from '../src/test-setup';

const sidebar = <button>New chat</button>;

function renderShell(props: Partial<React.ComponentProps<typeof SidebarShell>> = {}) {
  const onSidebarOpenChange = vi.fn();
  const result = render(
    <SidebarShell
      sidebar={sidebar}
      sidebarLabel="Conversations"
      sidebarOpen={false}
      onSidebarOpenChange={onSidebarOpenChange}
      {...props}
    >
      <p>Thread</p>
    </SidebarShell>
  );
  return { ...result, onSidebarOpenChange };
}

describe('SidebarShell', () => {
  describe('frame', () => {
    it('fills the dynamic viewport and clips its own overflow', () => {
      const { container } = renderShell();
      const frame = container.firstElementChild as HTMLElement;
      expect(frame).toHaveClass('flex', 'h-dvh', 'w-full', 'overflow-hidden', 'bg-surface-page');
      expect(sidebarShellVariants()).toContain('h-dvh');
    });

    it('merges className onto the frame', () => {
      const { container } = renderShell({ className: 'h-full' });
      expect(container.firstElementChild).toHaveClass('h-full');
      expect(container.firstElementChild).not.toHaveClass('h-dvh');
    });

    it('renders the one <main>, focusable programmatically, around children', () => {
      renderShell();
      const main = screen.getByRole('main');
      expect(main).toHaveAttribute('id', 'main');
      expect(main).toHaveAttribute('tabindex', '-1');
      expect(main).toHaveClass('min-w-0', 'flex-1', 'flex-col');
      expect(within(main).getByText('Thread')).toBeInTheDocument();
    });
  });

  describe('skip link', () => {
    it('is the first focusable element and targets main', async () => {
      const user = userEvent.setup();
      installMatchMedia(true);
      renderShell();
      await user.tab();
      const link = screen.getByRole('link', { name: 'Skip to content' });
      expect(link).toHaveFocus();
      expect(link).toHaveAttribute('href', '#main');
    });

    // `sr-only` would make it a 1px target; it waits off-screen at full size.
    it('keeps a 44px target and comes on screen with focus', () => {
      renderShell();
      const link = screen.getByRole('link', { name: 'Skip to content' });
      expect(link).toHaveClass('min-h-11', '-translate-y-[200%]', 'focus:translate-y-0');
      expect(link).not.toHaveClass('sr-only');
    });

    it('follows mainId and skipLinkLabel', () => {
      renderShell({ mainId: 'chat-main', skipLinkLabel: 'Skip to conversation' });
      expect(screen.getByRole('link', { name: 'Skip to conversation' })).toHaveAttribute(
        'href',
        '#chat-main'
      );
      expect(screen.getByRole('main')).toHaveAttribute('id', 'chat-main');
    });
  });

  describe('below lg — the drawer presentation', () => {
    it('renders no rail and no sidebar while closed', () => {
      renderShell();
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'New chat' })).not.toBeInTheDocument();
    });

    it('shows the sidebar in a drawer named by sidebarLabel when open', () => {
      renderShell({ sidebarOpen: true });
      const dialog = screen.getByRole('dialog', { name: 'Conversations' });
      expect(within(dialog).getByRole('button', { name: 'New chat' })).toBeInTheDocument();
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    });

    it('reports a close through onSidebarOpenChange(false)', async () => {
      const user = userEvent.setup();
      const { onSidebarOpenChange } = renderShell({ sidebarOpen: true });
      await user.click(screen.getByRole('button', { name: 'Hide conversations' }));
      await waitFor(() => expect(onSidebarOpenChange).toHaveBeenCalledWith(false));
    });
  });

  describe('at lg and up — the rail presentation', () => {
    it('renders the sidebar once, in a named navigation rail', () => {
      installMatchMedia(true);
      renderShell();
      const rail = screen.getByRole('navigation', { name: 'Conversations' });
      expect(rail).toHaveClass('w-72', 'shrink-0', 'bg-surface-chrome', 'border-border-structural');
      expect(within(rail).getByRole('button', { name: 'New chat' })).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: 'New chat' })).toHaveLength(1);
    });

    it('never mounts the drawer, even when sidebarOpen is true', () => {
      installMatchMedia(true);
      renderShell({ sidebarOpen: true });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: 'New chat' })).toHaveLength(1);
    });

    // Otherwise narrowing the window re-opens a drawer nobody asked for.
    it('closes a drawer left open when the rail takes over', () => {
      installMatchMedia(true);
      const { onSidebarOpenChange } = renderShell({ sidebarOpen: true });
      expect(onSidebarOpenChange).toHaveBeenCalledWith(false);
    });

    it('leaves a closed sidebar alone', () => {
      installMatchMedia(true);
      const { onSidebarOpenChange } = renderShell();
      expect(onSidebarOpenChange).not.toHaveBeenCalled();
    });

    it('puts the rail before main in document order', () => {
      installMatchMedia(true);
      renderShell();
      const rail = screen.getByRole('navigation');
      const main = screen.getByRole('main');
      expect(rail.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('renders no header row and no collapse control without onCollapsedChange', () => {
      installMatchMedia(true);
      renderShell();
      const rail = screen.getByRole('navigation', { name: 'Conversations' });
      expect(within(rail).queryByRole('button', { expanded: true })).toBeNull();
      expect(within(rail).queryByRole('heading')).toBeNull();
    });

    // The regression net for splitting the rail's padding between the rail and
    // its body: with neither new prop the rendered padding is what it was.
    it('pads exactly as it did before the header row existed', () => {
      installMatchMedia(true);
      renderShell();
      const rail = screen.getByRole('navigation', { name: 'Conversations' });
      const body = rail.firstElementChild as HTMLElement;
      const padding = [...rail.classList, ...body.classList].filter((name) =>
        /^p[a-z]?-/.test(name)
      );
      expect(new Set(padding)).toEqual(
        new Set([
          'px-3',
          'pt-[max(0.75rem,env(safe-area-inset-top))]',
          'pb-[max(0.75rem,env(safe-area-inset-bottom))]',
        ])
      );
    });
  });

  describe('collapsing the rail', () => {
    it('renders exactly one collapse control, which reports the collapse', async () => {
      const user = userEvent.setup();
      installMatchMedia(true);
      const onCollapsedChange = vi.fn();
      renderShell({ onCollapsedChange });
      const controls = screen.getAllByRole('button', { name: 'Hide conversations' });
      expect(controls).toHaveLength(1);
      expect(controls[0]).toHaveAttribute('aria-expanded', 'true');
      await user.click(controls[0]);
      expect(onCollapsedChange).toHaveBeenCalledExactlyOnceWith(true);
    });

    // Width is the only reason to collapse a rail, so there is no icon strip to
    // mount — and the sidebar must not exist twice while it is gone.
    it('renders no rail at all while collapsed at lg', () => {
      installMatchMedia(true);
      renderShell({ collapsed: true, onCollapsedChange: vi.fn() });
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'New chat' })).not.toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // `collapsed` is a separate axis from `sidebarOpen`, read only at `lg`.
    it('ignores collapsed below lg, where the drawer still opens', async () => {
      renderShell({ collapsed: true, onCollapsedChange: vi.fn(), sidebarOpen: true });
      const dialog = await screen.findByRole('dialog', { name: 'Conversations' });
      expect(within(dialog).getByRole('button', { name: 'New chat' })).toBeInTheDocument();
    });

    // The `<nav>` already carries `sidebarLabel`, so a drawn copy would say it
    // twice — and the rail's header then has the same shape a docked
    // `SidePanel`'s does: the collapse control, and nothing else.
    it('never draws sidebarLabel in the header row, with or without sidebarHeader', () => {
      installMatchMedia(true);
      renderShell({ onCollapsedChange: vi.fn() });
      const rail = screen.getByRole('navigation', { name: 'Conversations' });
      expect(within(rail).getByRole('heading', { name: 'Conversations' })).toHaveClass('sr-only');
      expect(within(rail).getByRole('button', { name: 'Hide conversations' })).toBeInTheDocument();
    });

    it('draws sidebarHeader in the rail header row, which then carries the name once', () => {
      installMatchMedia(true);
      renderShell({ sidebarHeader: <span>Chat</span>, onCollapsedChange: vi.fn() });
      const rail = screen.getByRole('navigation', { name: 'Conversations' });
      const header = within(rail).getByRole('heading', { name: 'Conversations' });
      expect(header).toHaveClass('sr-only');
      const brand = within(rail).getByText('Chat');
      expect(header.parentElement).toBe(brand.parentElement?.parentElement);
      expect(brand.parentElement).toHaveClass('min-w-0', 'flex-1');
      expect(
        brand.compareDocumentPosition(screen.getByRole('button', { name: 'Hide conversations' })) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    });

    // One header for both presentations: what the rail's row draws, the drawer's draws too, so a
    // switcher in it is reached the same way on a phone and on a desktop.
    it('draws sidebarHeader in the drawer header row below lg, in place of its title', async () => {
      renderShell({ sidebarHeader: <button type="button">Thesis</button>, sidebarOpen: true });
      const dialog = await screen.findByRole('dialog', { name: 'Conversations' });
      expect(within(dialog).getByRole('button', { name: 'Thesis' })).toBeInTheDocument();
      expect(within(dialog).getByText('Conversations')).toHaveClass('sr-only');
    });

    it('draws sidebarHeader in a rail header row even without a collapse control', () => {
      installMatchMedia(true);
      renderShell({ sidebarHeader: <button type="button">Thesis</button> });
      const rail = screen.getByRole('navigation', { name: 'Conversations' });
      expect(within(rail).getByRole('button', { name: 'Thesis' })).toBeInTheDocument();
      expect(within(rail).queryByRole('button', { name: 'Hide conversations' })).toBeNull();
    });

    it('shows the rail header while the rail holds no top inset of its own', () => {
      installMatchMedia(true);
      renderShell({ onCollapsedChange: vi.fn() });
      const rail = screen.getByRole('navigation', { name: 'Conversations' });
      expect(rail.className).not.toContain('safe-area-inset-top');
      const body = within(rail).getByRole('button', { name: 'New chat' })
        .parentElement as HTMLElement;
      expect(body).toHaveClass('pt-3', 'px-3');
    });
  });

  // The main column draws its opener only while the rail is away, so the control pressed to show
  // or hide the rail unmounts under the focus.
  describe('focus across a collapse, at lg', () => {
    function Page({ collapsed: given }: { collapsed?: boolean }) {
      const [state, setCollapsed] = useState(true);
      const collapsed = given ?? state;
      const railShown = useSidebarRailShown(collapsed);
      return (
        <SidebarShell
          sidebar={sidebar}
          sidebarLabel="Conversations"
          sidebarOpen={false}
          onSidebarOpenChange={vi.fn()}
          collapsed={collapsed}
          onCollapsedChange={setCollapsed}
        >
          <input aria-label="Message" />
          {!railShown && (
            <PaneToggle
              side="start"
              expanded={false}
              paneLabel="Conversations"
              onExpandedChange={(shown) => setCollapsed(!shown)}
            />
          )}
        </SidebarShell>
      );
    }

    it('moves to the rail’s hide control as it shows, and back to the opener as it hides', async () => {
      installMatchMedia(true);
      const user = userEvent.setup();
      render(<Page />);
      screen.getByRole('button', { name: 'Show conversations' }).focus();
      await user.keyboard('{Enter}');
      expect(screen.getByRole('button', { name: 'Hide conversations' })).toHaveFocus();

      await user.keyboard('{Enter}');
      expect(screen.getByRole('button', { name: 'Show conversations' })).toHaveFocus();
    });

    it('leaves focus where it is when the rail shows or hides from elsewhere', () => {
      installMatchMedia(true);
      const { rerender } = render(<Page collapsed />);
      const field = screen.getByRole('textbox', { name: 'Message' });
      field.focus();
      rerender(<Page collapsed={false} />);
      expect(screen.getByRole('navigation', { name: 'Conversations' })).toBeInTheDocument();
      expect(field).toHaveFocus();
      rerender(<Page collapsed />);
      expect(field).toHaveFocus();
    });
  });
});

describe('useSidebarRailShown', () => {
  it('is false below lg, where the sidebar is a drawer', () => {
    const { result } = renderHook(() => useSidebarRailShown(false));
    expect(result.current).toBe(false);
  });

  it('is false at lg while collapsed', () => {
    installMatchMedia(true);
    const { result } = renderHook(() => useSidebarRailShown(true));
    expect(result.current).toBe(false);
  });

  it('is true at lg while not collapsed, and with nothing passed', () => {
    installMatchMedia(true);
    expect(renderHook(() => useSidebarRailShown(false)).result.current).toBe(true);
    expect(renderHook(() => useSidebarRailShown()).result.current).toBe(true);
  });
});
