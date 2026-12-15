/**
 * Tests for AppShell — the shared responsive app shell (sticky app bar +
 * primary nav rail) for the SPA products.
 *
 * Pins the data-testid hooks (`app-shell`, `app-shell-nav`, `app-shell-bar`),
 * the class contract, and the two DOM orders ('top' and 'column').
 *
 * happy-dom loads no stylesheet; the class-string assertions assert the class
 * string, not computed geometry.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AppShell } from '../src/components/AppShell';
import type { AppShellDestination } from '../src/components/AppShell';

function Icon({ className }: { className?: string }) {
  return <span className={className}>icon</span>;
}

function Link({ to, label }: { to: string; label: string; icon: unknown; exact?: boolean }) {
  return <a data-testid={`link-${to}`}>{label}</a>;
}

const destinations: AppShellDestination[] = [
  { to: '/one', label: 'One', icon: Icon, exact: true },
  { to: '/two', label: 'Two', icon: Icon },
];

const baseProps = {
  destinations,
  railBrand: <span data-testid="rail-brand">Rail</span>,
  appBarBrand: <span data-testid="bar-brand">Bar</span>,
  linkComponent: Link,
  children: <div data-testid="content">Content</div>,
};

describe('AppShell', () => {
  describe('data-testid hooks', () => {
    it("renders all three hooks with appBarPlacement: 'top'", () => {
      render(<AppShell {...baseProps} appBarPlacement="top" />);
      expect(screen.getByTestId('app-shell')).toBeInTheDocument();
      expect(screen.getByTestId('app-shell-nav')).toBeInTheDocument();
      expect(screen.getByTestId('app-shell-bar')).toBeInTheDocument();
    });

    it("renders all three hooks with appBarPlacement: 'column'", () => {
      render(<AppShell {...baseProps} appBarPlacement="column" />);
      expect(screen.getByTestId('app-shell')).toBeInTheDocument();
      expect(screen.getByTestId('app-shell-nav')).toBeInTheDocument();
      expect(screen.getByTestId('app-shell-bar')).toBeInTheDocument();
    });
  });

  describe('class contract', () => {
    it('nav carries lg:z-auto at desktop', () => {
      render(<AppShell {...baseProps} appBarPlacement="top" />);
      // happy-dom loads no stylesheet; this asserts the class string, not
      // computed geometry.
      expect(screen.getByTestId('app-shell-nav').className).toMatch(/\blg:z-auto\b/);
    });

    it('app bar is the sticky element', () => {
      render(<AppShell {...baseProps} appBarPlacement="column" />);
      expect(screen.getByTestId('app-shell-bar').className).toMatch(/\bsticky\b/);
    });
  });

  describe('landmarks', () => {
    // Each SPA's page renders its own `<main id="main">` (the skip link's target)
    // through PageContainer; a second `main` from the shell nests two landmarks.
    it.each(['top', 'column'] as const)(
      "'%s': renders no main landmark of its own",
      (placement) => {
        render(<AppShell {...baseProps} appBarPlacement={placement} />);
        expect(screen.queryAllByRole('main')).toHaveLength(0);
      }
    );
  });

  describe('DOM order', () => {
    it("'top': header precedes the nav; nav is a sibling of the content", () => {
      render(<AppShell {...baseProps} appBarPlacement="top" />);
      const shell = screen.getByTestId('app-shell');
      const bar = screen.getByTestId('app-shell-bar');
      const nav = screen.getByTestId('app-shell-nav');
      const main = nav.parentElement?.querySelector('[data-testid="app-shell-content"]');
      expect(main).not.toBeNull();
      expect(bar.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // nav and main are siblings inside the flex row
      expect(nav.parentElement).toBe(main!.parentElement);
      expect(shell).toContainElement(nav);
    });

    it("'column': nav precedes the content column, and the app bar is inside the content column", () => {
      render(<AppShell {...baseProps} appBarPlacement="column" />);
      const nav = screen.getByTestId('app-shell-nav');
      const bar = screen.getByTestId('app-shell-bar');
      const main = screen.getByTestId('app-shell-content');
      expect(nav.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // The app bar and the content share the content column: same parent.
      expect(bar.parentElement).not.toBeNull();
      expect(bar.parentElement).toContainElement(main);
    });
  });

  describe('prop integration', () => {
    it('railBrand renders inside the nav rail', () => {
      render(<AppShell {...baseProps} appBarPlacement="column" />);
      expect(screen.getByTestId('app-shell-nav')).toContainElement(
        screen.getByTestId('rail-brand')
      );
    });

    it("appBarBrand renders inside the bar — 'top'", () => {
      render(<AppShell {...baseProps} appBarPlacement="top" />);
      expect(screen.getByTestId('app-shell-bar')).toContainElement(screen.getByTestId('bar-brand'));
    });

    it("appBarBrand renders inside the bar — 'column'", () => {
      render(<AppShell {...baseProps} appBarPlacement="column" />);
      expect(screen.getByTestId('app-shell-bar')).toContainElement(screen.getByTestId('bar-brand'));
    });

    it('destinations render through the passed linkComponent', () => {
      render(<AppShell {...baseProps} appBarPlacement="top" />);
      expect(screen.getByTestId('link-/one')).toBeInTheDocument();
      expect(screen.getByTestId('link-/two')).toBeInTheDocument();
    });

    it('appBarBrand render-prop form receives the bar className', () => {
      render(
        <AppShell
          {...baseProps}
          appBarPlacement="top"
          appBarBrand={({ className }) => (
            <span data-testid="bar-brand-render" className={className}>
              title
            </span>
          )}
        />
      );
      const span = screen.getByTestId('bar-brand-render');
      expect(screen.getByTestId('app-shell-bar')).toContainElement(span);
      expect(span.className).toMatch(/\bh-14\b/);
    });

    it("mobileNavZIndex: 'z-30' lands in the nav class string", () => {
      render(<AppShell {...baseProps} appBarPlacement="top" mobileNavZIndex="z-30" />);
      expect(screen.getByTestId('app-shell-nav').className).toMatch(/\bz-30\b/);
    });

    it("mobileNavZIndex defaults to 'z-40'", () => {
      render(<AppShell {...baseProps} appBarPlacement="top" />);
      expect(screen.getByTestId('app-shell-nav').className).toMatch(/\bz-40\b/);
    });

    it("'column' + appBarVisibility 'always': bar has no lg:hidden", () => {
      render(<AppShell {...baseProps} appBarPlacement="column" appBarVisibility="always" />);
      expect(screen.getByTestId('app-shell-bar').className).not.toMatch(/\blg:hidden\b/);
    });

    it("'column' default (mobile-only): bar carries lg:hidden", () => {
      render(<AppShell {...baseProps} appBarPlacement="column" />);
      expect(screen.getByTestId('app-shell-bar').className).toMatch(/\blg:hidden\b/);
    });

    it("bannerSlot renders between the bar and the content in 'column' mode", () => {
      render(
        <AppShell
          {...baseProps}
          appBarPlacement="column"
          bannerSlot={<div data-testid="banner">banner</div>}
        />
      );
      const bar = screen.getByTestId('app-shell-bar');
      const banner = screen.getByTestId('banner');
      const main = screen.getByTestId('app-shell-content');
      expect(bar.compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(banner.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('appBarControls render in the bar right slot', () => {
      render(
        <AppShell
          {...baseProps}
          appBarPlacement="top"
          appBarControls={<button data-testid="controls">c</button>}
        />
      );
      expect(screen.getByTestId('app-shell-bar')).toContainElement(screen.getByTestId('controls'));
    });
  });
});
