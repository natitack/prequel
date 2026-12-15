/**
 * Tests for NavigationMenu component
 */
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ownClasses } from './own-classes';
import { NavigationMenu } from '../src/components/NavigationMenu';

function Menu({ current }: { current?: 'page' | true }) {
  return (
    <NavigationMenu aria-label="Site">
      <NavigationMenu.Link href="/" current={current}>
        Home
      </NavigationMenu.Link>
      <NavigationMenu.Link href="https://blog.example.com">Blog</NavigationMenu.Link>
    </NavigationMenu>
  );
}

describe('NavigationMenu', () => {
  it('is a named navigation landmark holding a list of links, in order', () => {
    render(<Menu />);
    const nav = screen.getByRole('navigation', { name: 'Site' });
    const items = within(nav).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(nav).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    expect(within(nav).getByRole('link', { name: 'Blog' })).toHaveAttribute(
      'href',
      'https://blog.example.com'
    );
  });

  it('marks no link current by default', () => {
    render(<Menu />);
    for (const link of screen.getAllByRole('link')) {
      expect(link).not.toHaveAttribute('aria-current');
    }
  });

  it('marks the page being shown', () => {
    render(<Menu current="page" />);
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Blog' })).not.toHaveAttribute('aria-current');
  });

  it('marks the section that holds the page', () => {
    render(<Menu current />);
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'true');
  });

  it('gives a current link the classes of any other, so marking it moves nothing', () => {
    const classes = (current?: 'page') => {
      const { container, unmount } = render(<Menu current={current} />);
      const own = ownClasses(container.firstElementChild as Element).join(' ');
      unmount();
      return own;
    };
    expect(classes('page')).toEqual(classes());
    expect(classes()).toContain('flex items-center gap-4 font-sans');
    expect(classes()).toContain('whitespace-nowrap');
  });

  it('merges a custom className onto the list and a link', () => {
    render(
      <NavigationMenu aria-label="Site" className="gap-6">
        <NavigationMenu.Link href="/" className="font-medium">
          Home
        </NavigationMenu.Link>
      </NavigationMenu>
    );
    expect(screen.getByRole('list')).toHaveClass('gap-6');
    expect(screen.getByRole('link')).toHaveClass('font-medium');
  });

  it('is complete as static markup: a nav, a list and working links', () => {
    const html = renderToStaticMarkup(<Menu current="page" />);
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect(doc.querySelector('nav[aria-label="Site"] > ul')).not.toBeNull();
    expect(
      [...doc.querySelectorAll('nav li > a')].map((a) => [
        a.getAttribute('href'),
        a.getAttribute('aria-current'),
      ])
    ).toEqual([
      ['/', 'page'],
      ['https://blog.example.com', null],
    ]);
    expect(doc.querySelector('button, script')).toBeNull();
  });
});
