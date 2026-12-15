/**
 * Tests for `Card` and its named subcomponents.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Card, CardHeader, CardContent, CardFooter, CardAction } from '../src/components/Card';
import { itForwardsHostProps } from './conformance';

describe('Card', () => {
  describe('rendering', () => {
    it('renders children', () => {
      render(<Card>Card content</Card>);
      expect(screen.getByText('Card content')).toBeInTheDocument();
    });

    it('renders as a div', () => {
      render(<Card data-testid="card">Content</Card>);
      expect(screen.getByTestId('card').tagName).toBe('DIV');
    });
  });

  itForwardsHostProps({ render: (props) => <Card {...props}>Content</Card> });

  describe('variants', () => {
    it('renders default variant by default', () => {
      render(<Card data-testid="card">Content</Card>);
      expect(screen.getByTestId('card')).toHaveClass('bg-surface-page', 'border-border-structural');
    });

    // Rule 3: a card casts no shadow and does not float; `elevated` renders as `default`.
    it('renders elevated variant as default, with no shadow', () => {
      render(
        <Card variant="elevated" data-testid="card">
          Content
        </Card>
      );
      const card = screen.getByTestId('card');
      expect(card).toHaveClass('bg-surface-page', 'border-border-structural');
      expect(card.className).not.toMatch(/\bshadow-/);
    });

    it('renders subtle variant', () => {
      render(
        <Card variant="subtle" data-testid="card">
          Content
        </Card>
      );
      // Rule 4: `subtle` separates tonally, not by shadow.
      const card = screen.getByTestId('card');
      expect(card).toHaveClass('bg-surface-chrome');
      expect(card.className).not.toMatch(/\bshadow-/);
    });
  });

  describe('sizes', () => {
    it('renders md size by default', () => {
      render(<Card data-testid="card">Content</Card>);
      expect(screen.getByTestId('card')).toHaveClass('p-4');
      expect(screen.getByTestId('card')).toHaveClass('sm:p-6');
    });

    it('renders sm size', () => {
      render(
        <Card size="sm" data-testid="card">
          Content
        </Card>
      );
      expect(screen.getByTestId('card')).toHaveClass('p-3');
      expect(screen.getByTestId('card')).toHaveClass('sm:p-4');
    });

    it('renders lg size', () => {
      render(
        <Card size="lg" data-testid="card">
          Content
        </Card>
      );
      expect(screen.getByTestId('card')).toHaveClass('p-6');
      expect(screen.getByTestId('card')).toHaveClass('sm:p-8');
    });
  });

  describe('radius', () => {
    // `md`, `lg` and `xl` each name a real tier, all derived from the `--radius` preference.
    it.each([
      ['md', 'rounded-control'],
      ['lg', 'rounded-surface'],
      ['xl', 'rounded-window'],
    ] as const)('renders radius=%s as %s', (radius, expected) => {
      render(
        <Card radius={radius} data-testid="card">
          Content
        </Card>
      );
      expect(screen.getByTestId('card').className).toContain(expected);
    });

    it('gives each radius tier a distinct class', () => {
      const seen = (['md', 'lg', 'xl'] as const).map((radius) => {
        const { unmount } = render(
          <Card radius={radius} data-testid={`card-${radius}`}>
            Content
          </Card>
        );
        const cls = screen.getByTestId(`card-${radius}`).className;
        const match = /rounded-\S+/.exec(cls);
        unmount();
        return match?.[0];
      });
      expect(new Set(seen).size).toBe(3);
    });

    it('defaults to the surface tier when no radius prop set', () => {
      render(<Card data-testid="card">Content</Card>);
      expect(screen.getByTestId('card').className).toContain('rounded-surface');
    });
  });
});

describe('CardHeader', () => {
  it('renders header content', () => {
    render(
      <Card>
        <CardHeader>Header Title</CardHeader>
      </Card>
    );
    expect(screen.getByText('Header Title')).toBeInTheDocument();
  });

  it('applies custom className to header container', () => {
    render(
      <Card data-testid="card">
        <CardHeader className="custom-header">Header</CardHeader>
      </Card>
    );
    const card = screen.getByTestId('card');
    const headerDiv = card.querySelector('.custom-header');
    expect(headerDiv).toBeInTheDocument();
  });
});

describe('CardContent', () => {
  it('renders content', () => {
    render(
      <Card>
        <CardContent>Body content here</CardContent>
      </Card>
    );
    expect(screen.getByText('Body content here')).toBeInTheDocument();
  });

  it('applies custom className', () => {
    render(
      <Card>
        <CardContent className="custom-body">Body</CardContent>
      </Card>
    );
    expect(screen.getByText('Body')).toHaveClass('custom-body');
  });
});

describe('CardFooter', () => {
  it('renders footer content', () => {
    render(
      <Card>
        <CardFooter>Footer content</CardFooter>
      </Card>
    );
    expect(screen.getByText('Footer content')).toBeInTheDocument();
  });

  it('has border top styling', () => {
    render(
      <Card>
        <CardFooter>Footer</CardFooter>
      </Card>
    );
    expect(screen.getByText('Footer')).toHaveClass('border-t', 'border-border-structural');
  });

  it('applies custom className', () => {
    render(
      <Card>
        <CardFooter className="custom-footer">Footer</CardFooter>
      </Card>
    );
    expect(screen.getByText('Footer')).toHaveClass('custom-footer');
  });
});

describe('Card compound usage (named exports)', () => {
  it('renders complete card with all sections', () => {
    render(
      <Card>
        <CardHeader>Card Title</CardHeader>
        <CardContent>Main content goes here</CardContent>
        <CardFooter>Footer actions</CardFooter>
      </Card>
    );

    expect(screen.getByText('Card Title')).toBeInTheDocument();
    expect(screen.getByText('Main content goes here')).toBeInTheDocument();
    expect(screen.getByText('Footer actions')).toBeInTheDocument();
  });

  it('renders card with only header and content', () => {
    render(
      <Card>
        <CardHeader>Title Only</CardHeader>
        <CardContent>Content only</CardContent>
      </Card>
    );

    expect(screen.getByText('Title Only')).toBeInTheDocument();
    expect(screen.getByText('Content only')).toBeInTheDocument();
  });

  it('renders card with direct children (no subcomponents)', () => {
    render(<Card>Direct content without subcomponents</Card>);
    expect(screen.getByText('Direct content without subcomponents')).toBeInTheDocument();
  });
});

describe('Card exports', () => {
  // The legacy `Card.Header` / `Card.Body` / `Card.Footer` static properties must stay absent.
  it('does not expose legacy static-property aliases on Card', () => {
    expect((Card as unknown as { Header?: unknown }).Header).toBeUndefined();
    expect((Card as unknown as { Body?: unknown }).Body).toBeUndefined();
    expect((Card as unknown as { Footer?: unknown }).Footer).toBeUndefined();
  });
});

describe('CardAction', () => {
  it('renders children inside an action wrapper', () => {
    render(
      <CardAction>
        <button type="button">Edit</button>
      </CardAction>
    );
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
  });

  it('applies custom className alongside variant defaults', () => {
    render(
      <CardAction className="custom-action">
        <span data-testid="action-child">action</span>
      </CardAction>
    );
    const child = screen.getByTestId('action-child');
    expect(child.parentElement).toHaveClass('custom-action');
  });
});
