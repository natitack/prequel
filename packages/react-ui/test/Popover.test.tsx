/**
 * Tests for the Base UI popover wrapper: controlled open and close, dismissal and custom styling.
 */
import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Popover } from '../src/components/Popover';
import { Button } from '../src/components/Button';
import { Z_POPOVER } from '../src/lib/z-index';
import { installPortalRoot } from '../src/test-setup';
import { describeOverlay } from './overlay';

function renderPopover(props: Partial<React.ComponentProps<typeof Popover>> = {}) {
  const defaultProps = {
    isOpen: false,
    onOpenChange: vi.fn(),
    content: <div>Popover content</div>,
    children: <button>Trigger</button>,
    ...props,
  };

  return {
    ...render(<Popover {...defaultProps} />),
    onOpenChange: defaultProps.onOpenChange,
  };
}

installPortalRoot();

describe('Popover', () => {
  describe('rendering', () => {
    it('renders trigger element', () => {
      renderPopover();
      expect(screen.getByText('Trigger')).toBeInTheDocument();
    });

    it('does not render content when closed', () => {
      renderPopover({ isOpen: false });
      expect(screen.queryByText('Popover content')).not.toBeInTheDocument();
    });

    it('renders content when open', () => {
      renderPopover({ isOpen: true });
      expect(screen.getByText('Popover content')).toBeInTheDocument();
    });

    it('names its dialog by `label`', () => {
      renderPopover({ isOpen: true, label: 'Tools' });
      expect(screen.getByRole('dialog', { name: 'Tools' })).toHaveTextContent('Popover content');
    });

    it('draws over a positioned neighbour: the tier is on the positioner, not the popup', () => {
      renderPopover({ isOpen: true });
      const popup = document.querySelector<HTMLElement>('[data-popover]');
      expect(popup?.style.zIndex).toBe('');
      expect(popup?.parentElement?.style.zIndex).toBe(String(Z_POPOVER));
    });

    it('focuses what `initialFocus` names on open', async () => {
      const user = userEvent.setup();
      const field = { current: null as HTMLInputElement | null };
      function Controlled() {
        const [open, setOpen] = useState(false);
        return (
          <Popover
            isOpen={open}
            onOpenChange={setOpen}
            initialFocus={field}
            content={
              <div>
                <button type="button">First</button>
                <input ref={field} aria-label="Second" />
              </div>
            }
          >
            <button type="button">Trigger</button>
          </Popover>
        );
      }
      render(<Controlled />);
      await user.click(screen.getByRole('button', { name: 'Trigger' }));
      await waitFor(() => expect(screen.getByRole('textbox', { name: 'Second' })).toHaveFocus());
    });
  });

  describeOverlay({
    render: (onClose) => (
      <Popover
        isOpen
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        content={<div>Popover content</div>}
      >
        <button>Trigger</button>
      </Popover>
    ),
    // The positioner carries the tier: the popup is not positioned, so its own would stack nothing.
    popup: () => document.querySelector<HTMLElement>('[data-popover]')?.parentElement ?? null,
    zIndex: Z_POPOVER,
    closesOnEscape: true,
    // A popover has no backdrop of its own: a press anywhere outside it closes it.
    backdrop: { element: () => document.body, closes: true },
  });

  describe('escape key', () => {
    it('does not respond to Escape when closed', async () => {
      const user = userEvent.setup();
      const { onOpenChange } = renderPopover({ isOpen: false });

      await user.keyboard('{Escape}');

      expect(onOpenChange).not.toHaveBeenCalled();
    });
  });

  describe('custom className', () => {
    it('applies className to content wrapper', () => {
      renderPopover({ isOpen: true, className: 'custom-popover' });
      const content = screen.getByText('Popover content').parentElement;
      expect(content).toHaveClass('custom-popover');
    });
  });

  // A non-element child is not forwarded: the fallback keeps Base UI's own wrapper with the
  // explicit tabindex. Both branches must hold this.
  describe('fallback path — non-element children', () => {
    it("keeps a text child on Base UI's own wrapper", () => {
      const { container } = renderPopover({ children: 'Plain text trigger' });
      const text = screen.getByText('Plain text trigger');
      expect(text).toBeInTheDocument();
      // The fallback keeps the element with the tabindex that forwarding drops.
      expect(container.querySelectorAll('[tabindex]').length).toBeGreaterThan(0);
    });

    it("still renders an element child's text while the forward is absent", () => {
      renderPopover({ children: <button>Trigger</button> });
      expect(screen.getByText('Trigger')).toBeInTheDocument();
    });
  });

  // A single element child is forwarded, so the only tabindex is on the trigger itself.
  // The tabindex must sit on the trigger itself, not on a Base UI wrapper `<div>`.
  describe('render-forward contract', () => {
    it('renders a single element child as one control with a live class', () => {
      const { container } = renderPopover({
        children: <button className="inline-flex">Apply</button>,
      });
      // Base UI's `<div role="button">` wrapper would match alongside the real button.
      expect(screen.getAllByRole('button', { name: 'Apply' })).toHaveLength(1);
      expect(screen.getByText('Apply').tagName).toBe('BUTTON');
      expect(container.querySelectorAll('[tabindex]')).toHaveLength(1);
      expect(screen.getByText('Apply').className).toContain('inline-flex');
    });
  });

  // Mirrors Menu.test.tsx's "renders one button" case. Base UI sets `role="button"` only on its
  // wrapper, so a role selector matches the broken DOM and not the fixed native `<button>`.
  describe('Popover.Trigger forwarding', () => {
    it('renders ONE control when given a <Button> child', () => {
      const { container } = render(
        <Popover isOpen={false} onOpenChange={vi.fn()} content={<div>Body</div>}>
          <Button variant="outline">Apply</Button>
        </Popover>
      );
      const trigger = screen.getByRole('button', { name: 'Apply' });
      expect(trigger.tagName).toBe('BUTTON');
      expect(trigger.className).toContain('inline-flex');
      // One tab stop: exactly one tabindex carrier, and it is the trigger itself.
      const tabbable = container.querySelectorAll('[tabindex]');
      expect(tabbable).toHaveLength(1);
      expect(tabbable[0]).toBe(trigger);
    });

    // Text children stay on Base UI's own button: the forward's boundary.
    it("keeps text children on Base UI's own trigger element", () => {
      const { container } = render(
        <Popover isOpen={false} onOpenChange={vi.fn()} content={<div>Body</div>}>
          Just text
        </Popover>
      );
      expect(screen.getByRole('button', { name: 'Just text' })).toBeInTheDocument();
      expect(container.querySelectorAll('[tabindex]').length).toBeGreaterThan(0);
    });
  });

  describe('uncontrolled', () => {
    it('opens from defaultOpen without a controlled isOpen prop', () => {
      render(
        <Popover defaultOpen content={<div>Uncontrolled content</div>}>
          <button>Trigger</button>
        </Popover>
      );
      expect(screen.getByText('Uncontrolled content')).toBeInTheDocument();
    });

    it('stays closed by default when uncontrolled', () => {
      render(
        <Popover content={<div>Hidden content</div>}>
          <button>Trigger</button>
        </Popover>
      );
      expect(screen.queryByText('Hidden content')).not.toBeInTheDocument();
    });
  });

  describe('CVA variants', () => {
    it('paints the popup as a surfaced window panel', () => {
      renderPopover({ isOpen: true });
      const popup = screen.getByText('Popover content').parentElement;
      expect(popup).toHaveClass('bg-surface-page', 'rounded-window', 'shadow-overlay');
    });
  });
});
