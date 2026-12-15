/** The overlay contract: the popup portals at its z-index tier, and each close path calls back. */
import type { ReactElement } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Drawer } from '../src/components/Drawer';
import { installPortalRoot } from '../src/test-setup';

type User = ReturnType<typeof userEvent.setup>;

export interface OverlayContract {
  /** The overlay, open, calling `onClose` from every path that closes it. */
  render: (onClose: () => void) => ReactElement;
  /** Opens it after rendering, for an overlay opened from a trigger. */
  open?: (user: User) => Promise<void>;
  /** The popup: the element that portals and carries the z-index. */
  popup: () => HTMLElement | null;
  zIndex: number;
  /** The accessible name of a button inside the popup that closes it. */
  closeButton?: string;
  closesOnEscape?: boolean;
  /** The backdrop, and whether a click on it closes the overlay. */
  backdrop?: { element: () => HTMLElement | null; closes: boolean };
  /** Opened from inside a `Drawer`, it dims the drawer with a backdrop of its own. */
  dimsAParent?: boolean;
}

const dimmers = () => [
  ...document.querySelectorAll<HTMLElement>('[role="presentation"].bg-black\\/50'),
];

async function renderOpen(contract: OverlayContract) {
  const user = userEvent.setup();
  const onClose = vi.fn();
  render(contract.render(onClose));
  await contract.open?.(user);
  return { user, onClose };
}

export function describeOverlay(contract: OverlayContract): void {
  const { popup, zIndex, closeButton, closesOnEscape, backdrop, dimsAParent } = contract;

  describe('overlay contract', () => {
    installPortalRoot();

    it('portals into #app-portal-root, at its z-index tier', async () => {
      await renderOpen(contract);
      const portalRoot = document.getElementById('app-portal-root');
      await waitFor(() => expect(portalRoot?.contains(popup())).toBe(true));
      expect(popup()?.style.zIndex).toBe(String(zIndex));
    });

    if (closeButton) {
      it(`closes from its ${closeButton} button`, async () => {
        const { user, onClose } = await renderOpen(contract);
        await user.click(screen.getByRole('button', { name: closeButton }));
        await waitFor(() => expect(onClose).toHaveBeenCalled());
      });
    }

    if (closesOnEscape) {
      it('closes on Escape', async () => {
        const { user, onClose } = await renderOpen(contract);
        await user.keyboard('{Escape}');
        await waitFor(() => expect(onClose).toHaveBeenCalled());
      });
    }

    if (backdrop) {
      it(`${backdrop.closes ? 'closes' : 'stays open'} on a backdrop click`, async () => {
        const { user, onClose } = await renderOpen(contract);
        const element = backdrop.element();
        expect(element).not.toBeNull();
        await user.click(element as HTMLElement);
        if (backdrop.closes) await waitFor(() => expect(onClose).toHaveBeenCalled());
        else expect(onClose).not.toHaveBeenCalled();
      });
    }

    if (dimsAParent) {
      it('dims the Drawer it opens from with a backdrop of its own, stacked above it', async () => {
        const user = userEvent.setup();
        render(
          <Drawer isOpen onClose={vi.fn()} title="Details">
            {contract.render(vi.fn())}
          </Drawer>
        );
        await contract.open?.(user);
        await waitFor(() => expect(dimmers()).toHaveLength(2));
        const [, own] = dimmers();
        const drawer = document.querySelector('[data-drawer]') as HTMLElement;
        expect(own.hidden).toBe(false);
        // One tier, so the later node paints on top: the backdrop must follow the drawer.
        expect(own.style.zIndex).toBe(drawer.style.zIndex);
        expect(drawer.compareDocumentPosition(own) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      });
    }
  });
}
