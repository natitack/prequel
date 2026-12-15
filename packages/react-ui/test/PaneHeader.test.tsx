/**
 * Tests for PaneHeader. The class strings carry the geometry, so they are asserted directly:
 * a pane whose header loses its safe-area inset starts under a phone's clock.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  PaneHeader,
  paneHeaderTitleVariants,
  paneHeaderVariants,
} from '../src/components/PaneHeader';

const row = (container: HTMLElement) => container.firstElementChild as HTMLElement;

describe('PaneHeader', () => {
  describe('the title', () => {
    it('is an h2 by default, and an h1 for a page of its own', () => {
      const { container } = render(<PaneHeader title="Details" />);
      expect(screen.getByRole('heading', { level: 2, name: 'Details' })).toBeInTheDocument();
      expect(container.querySelector('h1')).toBeNull();

      render(<PaneHeader level={1} title="Deload week plan" />);
      expect(
        screen.getByRole('heading', { level: 1, name: 'Deload week plan' })
      ).toBeInTheDocument();
    });

    it('clamps to two lines by default and keeps a long word breakable', () => {
      render(<PaneHeader title="Details" />);
      const heading = screen.getByRole('heading', { name: 'Details' });
      expect(heading).toHaveClass('line-clamp-2', '[overflow-wrap:anywhere]');
      expect(heading).not.toHaveClass('truncate');
    });

    it('truncates to one line with titleLines={1}', () => {
      render(<PaneHeader title="Details" titleLines={1} />);
      const heading = screen.getByRole('heading', { name: 'Details' });
      expect(heading).toHaveClass('truncate', '[overflow-wrap:anywhere]');
      expect(heading).not.toHaveClass('line-clamp-2');
    });

    // The region around it already carries the name; the heading would repeat it.
    it('keeps the text for a screen reader and hides it visually with hideTitle', () => {
      const { container } = render(<PaneHeader title="Conversations" hideTitle />);
      expect(screen.getByRole('heading', { name: 'Conversations' })).toHaveClass('sr-only');
      expect(screen.getByText('Conversations')).toBeInTheDocument();
      expect(row(container)).toHaveClass('justify-end');
    });

    it('does not push the controls to the end while the title is shown', () => {
      const { container } = render(<PaneHeader title="Conversations" />);
      expect(row(container)).not.toHaveClass('justify-end');
    });

    // Only a header whose edges reserve equal slots can centre its title; the pane opts in.
    it('merges titleClassName onto the heading, keeping the shared shape', () => {
      render(<PaneHeader title="Deload week plan" titleClassName="text-center lg:text-start" />);
      const heading = screen.getByRole('heading', { name: 'Deload week plan' });
      expect(heading).toHaveClass('text-center', 'lg:text-start', 'line-clamp-2', 'flex-1');
    });
  });

  describe('loading', () => {
    it('stands a skeleton in the title’s place and renders no heading', () => {
      const { container } = render(<PaneHeader title="Not known yet" loading />);
      expect(screen.queryByRole('heading')).toBeNull();
      const skeleton = container.querySelector('.animate-pulse') as HTMLElement;
      expect(skeleton).toHaveClass('h-5', 'w-full', 'max-w-48');
      expect(skeleton).toHaveAttribute('aria-hidden', 'true');
    });

    // A centred skeleton would read as a bar floating in the row.
    it('does not take titleClassName, which belongs to the heading', () => {
      const { container } = render(
        <PaneHeader title="Not known yet" loading titleClassName="text-center" />
      );
      expect(container.querySelector('.animate-pulse')).not.toHaveClass('text-center');
    });
  });

  describe('slots', () => {
    it('draws leading, then the title, then trailing', () => {
      render(
        <PaneHeader
          title="Details"
          leading={<button>Back</button>}
          trailing={<button>Hide</button>}
        />
      );
      const back = screen.getByRole('button', { name: 'Back' });
      const heading = screen.getByRole('heading', { name: 'Details' });
      const hide = screen.getByRole('button', { name: 'Hide' });
      expect(back.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(heading.compareDocumentPosition(hide) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('carries an id, for an opener’s aria-controls, and merges className', () => {
      const { container } = render(<PaneHeader title="Details" id="pane-head" className="z-10" />);
      expect(row(container)).toHaveAttribute('id', 'pane-head');
      expect(row(container)).toHaveClass('z-10');
    });
  });

  describe('subtitle', () => {
    it('draws under the title, outside the heading, between the controls', () => {
      render(
        <PaneHeader
          title="Kitchen layout"
          subtitle={<a href="/w/1">Home reno</a>}
          leading={<button type="button">Back</button>}
          trailing={<button type="button">More</button>}
        />
      );
      const row = screen.getByRole('banner');
      const heading = screen.getByRole('heading', { name: 'Kitchen layout' });
      const link = screen.getByRole('link', { name: 'Home reno' });

      expect(row.children).toHaveLength(3);
      expect(row.children[1]?.children[0]).toBe(heading);
      expect(row.children[1]?.children[1]).toBe(link);
      expect(heading.textContent).toBe('Kitchen layout');
    });

    it('keeps the row’s stretch on the stack, so the title has every width the row leaves', () => {
      render(<PaneHeader title="Kitchen layout" subtitle="Home reno" />);
      const heading = screen.getByRole('heading', { name: 'Kitchen layout' });

      expect(heading.className).toContain('flex-none');
      expect(heading.className).not.toContain('flex-1');
      expect(heading.parentElement?.className).toContain('flex-1');
      expect(heading.parentElement?.className).toContain('min-w-0');
    });

    it('leaves the markup as it was with none, whichever falsy thing it is given', () => {
      for (const subtitle of [undefined, null, false] as const) {
        const { unmount } = render(<PaneHeader title="Details" subtitle={subtitle} />);
        const heading = screen.getByRole('heading', { name: 'Details' });
        expect(heading.parentElement).toBe(screen.getByRole('banner'));
        expect(heading.className).toContain('flex-1');
        unmount();
      }
    });

    it('draws none beside a loading skeleton, whose name has not arrived', () => {
      render(<PaneHeader title="Kitchen layout" loading subtitle={<a href="/w/1">Home reno</a>} />);
      expect(screen.queryByRole('link')).toBeNull();
    });
  });

  describe('geometry', () => {
    // The row grows by the inset rather than starting under the clock.
    it('pays the top safe-area inset twice over with topInset="safe"', () => {
      const safe = paneHeaderVariants({ topInset: 'safe' });
      expect(safe).toContain('min-h-[calc(3.5rem+env(safe-area-inset-top))]');
      expect(safe).toContain('pt-[calc(0.5rem+env(safe-area-inset-top))]');
      expect(safe).toContain('pb-2');
    });

    // A second inset, inside a surface that already paid one, pushes the row down the pane.
    it('pays none of it with topInset="none"', () => {
      const none = paneHeaderVariants({ topInset: 'none' });
      expect(none).toContain('min-h-14');
      expect(none).not.toContain('safe-area-inset-top');
    });

    it('keeps the inline-start gutter and the divider', () => {
      const classes = paneHeaderVariants();
      expect(classes).toContain('ps-[max(1rem,env(safe-area-inset-left))]');
      expect(classes).toContain('border-b');
      expect(paneHeaderVariants({ divider: false })).not.toContain('border-b');
    });

    it('is chrome: it does not scroll with the body below it', () => {
      expect(paneHeaderVariants()).toContain('shrink-0');
    });

    it('ends in a control gutter with trailing content, a word gutter without', () => {
      const { container: withControl } = render(
        <PaneHeader title="Details" trailing={<button>Hide</button>} />
      );
      expect(row(withControl)).toHaveClass('pe-[max(0.5rem,env(safe-area-inset-right))]');

      const { container: bare } = render(<PaneHeader title="Details" />);
      expect(row(bare)).toHaveClass('pe-[max(1rem,env(safe-area-inset-right))]');
    });

    it('lets an explicit end win over that default', () => {
      const { container } = render(
        <PaneHeader title="Details" trailing={<button>Hide</button>} end="gutter" />
      );
      expect(row(container)).toHaveClass('pe-[max(1rem,env(safe-area-inset-right))]');
      expect(row(container)).not.toHaveClass('pe-[max(0.5rem,env(safe-area-inset-right))]');
    });
  });

  it('exports callable CVAs', () => {
    expect(paneHeaderVariants()).toContain('flex');
    expect(paneHeaderTitleVariants()).toContain('font-semibold');
    expect(paneHeaderTitleVariants({ lines: 1 })).toContain('truncate');
  });
});
