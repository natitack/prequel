/**
 * Tests for Listings.
 */
import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { Listings } from '../src/components/Listings';

describe('Listings', () => {
  it('links each title to its page in a new tab, and names where it goes', () => {
    render(
      <Listings
        label="Mini PCs"
        items={[{ title: 'M75q Gen 2', href: 'https://www.ebay.com/itm/1', price: '$259.99' }]}
      />
    );
    const list = screen.getByRole('list', { name: 'Mini PCs' });
    const link = within(list).getByRole('link', { name: 'M75q Gen 2' });
    expect(link).toHaveAttribute('href', 'https://www.ebay.com/itm/1');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(list).getByText('ebay.com')).toBeInTheDocument();
    expect(within(list).getByText('$259.99')).toBeInTheDocument();
  });

  it('leaves a title as text when its link is not http(s)', () => {
    render(<Listings items={[{ title: 'Sly', href: 'javascript:alert(1)' }]} />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Sly')).toBeInTheDocument();
  });

  it('shows every fact label first seen first, skipping empty values', () => {
    render(
      <Listings
        items={[
          { title: 'A', facts: { Seller: 'munimetal', Returns: true } },
          { title: 'B', facts: { Seller: '', Sold: 156, Returns: null } },
        ]}
      />
    );
    const [a, b] = screen.getAllByRole('listitem');
    expect(
      within(a)
        .getAllByRole('term')
        .map((t) => t.textContent)
    ).toEqual(['Seller', 'Returns']);
    expect(within(a).getByText('Yes')).toBeInTheDocument();
    expect(
      within(b)
        .getAllByRole('term')
        .map((t) => t.textContent)
    ).toEqual(['Sold']);
    expect(within(b).getByText('156')).toBeInTheDocument();
  });

  it('shows only the facts asked for, in their order', () => {
    render(
      <Listings facts={['B', 'A']} items={[{ title: 'X', facts: { A: '1', B: '2', C: '3' } }]} />
    );
    expect(screen.getAllByRole('term').map((t) => t.textContent)).toEqual(['B', 'A']);
  });

  it('gives every card a thumbnail square once any listing has a picture', () => {
    const { container } = render(
      <Listings items={[{ title: 'Pictured', image: '/a.png' }, { title: 'Not' }]} />
    );
    const images = container.querySelectorAll('img');
    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute('alt', '');
    expect(container.querySelectorAll('li > div:first-child svg')).toHaveLength(1);
  });

  it('draws no thumbnail column when no listing has a picture', () => {
    const { container } = render(<Listings items={[{ title: 'A' }, { title: 'B' }]} />);
    expect(container.querySelectorAll('img, svg')).toHaveLength(0);
  });

  it('falls back to the square when a picture fails to load', () => {
    const { container } = render(<Listings items={[{ title: 'A', image: '/broken.png' }]} />);
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('keeps the price off the title line, so a range cannot squeeze it', () => {
    const { container } = render(
      <Listings
        items={[
          {
            title: 'Dell OptiPlex 7090 Micro Form Factor, Core i7-10700T, 32 GB, 1 TB SSD',
            href: 'https://www.ebay.com/itm/1',
            price: '$1,299.99–$1,499.99',
          },
        ]}
      />
    );

    const title = screen.getByRole('link', { name: /Dell OptiPlex/ });
    const price = screen.getByText('$1,299.99–$1,499.99');
    // Siblings would compete for the row: a range price takes half a phone's
    // column and the title then wraps to a dozen lines of one word each.
    expect(price.parentElement).not.toBe(title.parentElement);
    expect(title.compareDocumentPosition(price) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // And the title is never truncated: on a listing the tail of the name is
    // the specification someone is comparing.
    expect(title.className).not.toContain('line-clamp');
    expect(container.querySelector('[class*="line-clamp"]')).toBeNull();
  });

  it('draws the price and the host on one line', () => {
    render(
      <Listings items={[{ title: 'M75q', href: 'https://www.ebay.com/itm/1', price: '$259.99' }]} />
    );
    const price = screen.getByText('$259.99');
    expect(price.parentElement?.textContent).toContain('ebay.com');
  });
});
