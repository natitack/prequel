/**
 * Tests for SidePanel.
 */
import { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, renderHook, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SidePanel, useSidePanelDocked } from '../src/components/SidePanel';
import { paneHeaderVariants } from '../src/components/PaneHeader';
import { PaneToggle } from '../src/components/PaneToggle';
import { installMatchMedia, installPortalRoot } from '../src/test-setup';

/** Every media query matches: `lg` and up. */
const wide = () => installMatchMedia(true);

installPortalRoot();

describe('SidePanel', () => {
  it('is a region in the page at lg: no dialog, no backdrop, closed from its own button', async () => {
    wide();
    const onOpenChange = vi.fn();
    render(
      <SidePanel open onOpenChange={onOpenChange} title="Details" id="details">
        <p>inside</p>
      </SidePanel>
    );
    const region = screen.getByRole('complementary', { name: 'Details' });
    expect(region).toHaveAttribute('id', 'details');
    expect(within(region).getByRole('heading', { name: 'Details' })).toBeInTheDocument();
    expect(within(region).getByText('inside')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.setup().click(within(region).getByRole('button', { name: 'Hide details' }));
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('is gone at lg while closed', () => {
    wide();
    render(
      <SidePanel open={false} onOpenChange={vi.fn()} title="Details">
        <p>inside</p>
      </SidePanel>
    );
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.queryByText('inside')).toBeNull();
  });

  it('is a drawer below lg, whose close control carries the same name', async () => {
    installMatchMedia(false);
    const onOpenChange = vi.fn();
    render(
      <SidePanel open onOpenChange={onOpenChange} title="Details">
        <p>inside</p>
      </SidePanel>
    );
    const dialog = await screen.findByRole('dialog', { name: 'Details' });
    expect(within(dialog).getByText('inside')).toBeInTheDocument();
    expect(screen.queryByRole('complementary')).toBeNull();

    await userEvent.setup().click(within(dialog).getByRole('button', { name: 'Hide details' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  // The region already carries `title` as its accessible name, so hiding the
  // heading loses nothing — and a product drawing its own name in `headerLeading`
  // does not want it twice.
  it('keeps the name and hides the heading with hideTitle, docked and as a drawer', async () => {
    wide();
    const { unmount } = render(
      <SidePanel open hideTitle onOpenChange={vi.fn()} title="Details">
        <p>inside</p>
      </SidePanel>
    );
    expect(screen.getByRole('complementary', { name: 'Details' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Details' })).toHaveClass('sr-only');
    unmount();

    installMatchMedia(false);
    render(
      <SidePanel open hideTitle onOpenChange={vi.fn()} title="Details">
        <p>inside</p>
      </SidePanel>
    );
    const dialog = await screen.findByRole('dialog', { name: 'Details' });
    expect(within(dialog).getByText('Details')).toHaveClass('sr-only');
  });

  it('draws headerLeading before the title and headerTrailing before the collapse control', () => {
    wide();
    render(
      <SidePanel
        open
        onOpenChange={vi.fn()}
        title="Details"
        headerLeading={<button>Back</button>}
        headerTrailing={<button>Pin</button>}
      >
        <p>inside</p>
      </SidePanel>
    );
    const back = screen.getByRole('button', { name: 'Back' });
    const heading = screen.getByRole('heading', { name: 'Details' });
    const pin = screen.getByRole('button', { name: 'Pin' });
    const hide = screen.getByRole('button', { name: 'Hide details' });
    expect(back.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(heading.compareDocumentPosition(pin) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(pin.compareDocumentPosition(hide) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('names the docked panel from the collapse control, while it is in the page', () => {
    wide();
    render(
      <SidePanel open onOpenChange={vi.fn()} title="Details" id="details">
        <p>inside</p>
      </SidePanel>
    );
    expect(screen.getByRole('button', { name: 'Hide details' })).toHaveAttribute(
      'aria-controls',
      'details'
    );
    expect(screen.getByRole('button', { name: 'Hide details' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
  });

  // Both headers are the one variant function, so a divergence fails here
  // rather than on a phone: only the top inset differs, because the drawer's
  // popup has already paid it.
  it('draws both headers from paneHeaderVariants', async () => {
    wide();
    const { unmount } = render(
      <SidePanel open onOpenChange={vi.fn()} title="Details">
        <p>inside</p>
      </SidePanel>
    );
    const docked = screen.getByRole('heading', { name: 'Details' }).parentElement as HTMLElement;
    expect(docked.className).toBe(
      paneHeaderVariants({ topInset: 'safe', end: 'control', divider: true, hideTitle: false })
    );
    unmount();

    installMatchMedia(false);
    render(
      <SidePanel open onOpenChange={vi.fn()} title="Details">
        <p>inside</p>
      </SidePanel>
    );
    await screen.findByRole('dialog', { name: 'Details' });
    const drawer = screen.getByText('Details').parentElement as HTMLElement;
    expect(drawer.className).toBe(
      paneHeaderVariants({ topInset: 'none', end: 'control', divider: true, hideTitle: false })
    );
  });

  // One edge, one owner: the header and the body each pay the inline-end inset,
  // so the column does not pay it as well and indent everything inside it.
  it('leaves the inline-end inset to the rows that touch it', () => {
    wide();
    render(
      <SidePanel open onOpenChange={vi.fn()} title="Details">
        <p>inside</p>
      </SidePanel>
    );
    const region = screen.getByRole('complementary', { name: 'Details' });
    expect(region.className).not.toContain('safe-area-inset-right');
    expect(region).toHaveClass('pb-[env(safe-area-inset-bottom)]');
    const body = screen.getByText('inside').parentElement as HTMLElement;
    expect(body).toHaveClass('pe-[max(1rem,env(safe-area-inset-right))]', 'overflow-y-auto');
  });
});

// A page draws its opener only while the docked panel is away, as chat's header does, so the
// control pressed to show or hide the panel unmounts under the focus.
describe('SidePanel focus, docked', () => {
  function Page({ open: given }: { open?: boolean }) {
    const [state, setOpen] = useState(false);
    const open = given ?? state;
    return (
      <>
        <input aria-label="Message" />
        {!open && (
          <PaneToggle side="end" expanded={false} paneLabel="Details" onExpandedChange={setOpen} />
        )}
        <SidePanel open={open} onOpenChange={setOpen} title="Details">
          <button>Rename</button>
        </SidePanel>
      </>
    );
  }

  it('moves to its hide control as it opens, and back to the opener as it hides', async () => {
    wide();
    const user = userEvent.setup();
    render(<Page />);
    screen.getByRole('button', { name: 'Show details' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Hide details' })).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Show details' })).toHaveFocus();
  });

  it('leaves focus where it is when the panel opens or hides from elsewhere', () => {
    wide();
    const { rerender } = render(<Page open={false} />);
    const field = screen.getByRole('textbox', { name: 'Message' });
    field.focus();
    rerender(<Page open />);
    expect(screen.getByRole('complementary', { name: 'Details' })).toBeInTheDocument();
    expect(field).toHaveFocus();
    rerender(<Page open={false} />);
    expect(field).toHaveFocus();
  });

  it('takes no focus when it mounts open', () => {
    wide();
    render(<Page open />);
    expect(document.body).toHaveFocus();
  });
});

describe('SidePanel header and body', () => {
  it('draws `header` in the header row in place of the title, docked, keeping the name', () => {
    wide();
    render(
      <SidePanel open onOpenChange={vi.fn()} title="Side panel" header={<button>Files</button>}>
        <p>inside</p>
      </SidePanel>
    );
    const region = screen.getByRole('complementary', { name: 'Side panel' });
    const header = within(region).getByRole('banner');
    expect(within(header).getByRole('button', { name: 'Files' })).toBeInTheDocument();
    expect(within(header).getByRole('heading', { name: 'Side panel' })).toHaveClass('sr-only');
    expect(within(header).getByRole('button', { name: 'Hide side panel' })).toBeInTheDocument();
  });

  it('draws `header` in the drawer’s header row too', () => {
    installMatchMedia(false);
    render(
      <SidePanel open onOpenChange={vi.fn()} title="Side panel" header={<button>Files</button>}>
        <p>inside</p>
      </SidePanel>
    );
    const dialog = screen.getByRole('dialog', { name: 'Side panel' });
    expect(within(dialog).getByRole('button', { name: 'Files' })).toBeInTheDocument();
  });

  it('pads and scrolls its body unless it is flush, for content with a scroller of its own', () => {
    wide();
    const { rerender } = render(
      <SidePanel open onOpenChange={vi.fn()} title="Side panel">
        <p>inside</p>
      </SidePanel>
    );
    expect(screen.getByText('inside').parentElement).toHaveClass('overflow-y-auto', 'p-4');
    rerender(
      <SidePanel open onOpenChange={vi.fn()} title="Side panel" flush>
        <p>inside</p>
      </SidePanel>
    );
    const body = screen.getByText('inside').parentElement;
    expect(body).not.toHaveClass('overflow-y-auto');
    expect(body).toHaveClass('flex', 'flex-col');
  });

  it('gives a drawer a flush body too', () => {
    installMatchMedia(false);
    render(
      <SidePanel open onOpenChange={vi.fn()} title="Side panel" flush>
        <p>inside</p>
      </SidePanel>
    );
    const body = screen.getByText('inside').parentElement;
    expect(body).not.toHaveClass('overflow-y-auto');
    expect(body).toHaveClass('flex', 'flex-col');
  });
});

describe('useSidePanelDocked', () => {
  it('is false below the dock breakpoint, where the panel is a drawer', () => {
    installMatchMedia(false);
    expect(renderHook(() => useSidePanelDocked('xl')).result.current).toBe(false);
  });

  it('is true from it, where the panel is a column of the page', () => {
    wide();
    expect(renderHook(() => useSidePanelDocked()).result.current).toBe(true);
  });
});
