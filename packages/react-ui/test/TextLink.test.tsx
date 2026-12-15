import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TextLink, textLinkVariants, visitedLinkClass } from '../src/components/TextLink';

describe('TextLink', () => {
  it('is an underlined anchor that passes its attributes through', () => {
    render(
      <TextLink href="https://example.com/a" target="_blank" rel="noreferrer">
        Example
      </TextLink>
    );
    const link = screen.getByRole('link', { name: 'Example' });
    expect(link).toHaveAttribute('href', 'https://example.com/a');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveClass('underline');
  });

  it('keeps the 44px touch floor below md and merges className', () => {
    render(
      <TextLink href="/x" className="truncate">
        Example
      </TextLink>
    );
    expect(screen.getByRole('link')).toHaveClass('min-h-11', 'md:min-h-8', 'truncate');
  });

  it('changes colour once visited, where a router link keeps its own', () => {
    render(<TextLink href="https://example.com/a">Example</TextLink>);
    expect(screen.getByRole('link')).toHaveClass(visitedLinkClass);
    expect(textLinkVariants()).not.toContain(visitedLinkClass);
  });

  it('exposes the same classes for a router link', () => {
    expect(textLinkVariants()).toContain('focus-visible:ring-primary-8');
  });

  describe('textLinkVariants default density', () => {
    it('keeps the touch floor and inline-flex display for standalone links', () => {
      const classes = textLinkVariants().split(' ');
      const explicit = textLinkVariants({ density: 'default' }).split(' ');
      expect(classes).toEqual(explicit);
      expect(classes).toContain('inline-flex');
      expect(classes).toContain('min-h-11');
      expect(classes).toContain('md:min-h-8');
      expect(classes).toContain('text-primary-11');
      expect(classes).toContain('underline-offset-4');
    });
  });

  describe('textLinkVariants density inline', () => {
    it('renders inline display without the touch floor', () => {
      const classes = textLinkVariants({ density: 'inline' }).split(' ');
      expect(classes).toContain('inline');
      expect(classes).not.toContain('inline-flex');
      expect(classes).not.toContain('min-h-11');
      expect(classes).not.toContain('md:min-h-8');
    });

    it('is underlined at rest with a tighter offset', () => {
      const classes = textLinkVariants({ density: 'inline' }).split(' ');
      expect(classes).toContain('underline');
      expect(classes).toContain('underline-offset-2');
    });

    it('uses neutral colour and the shared control radius', () => {
      const classes = textLinkVariants({ density: 'inline' }).split(' ');
      expect(classes).toContain('text-neutral-11');
      expect(classes).toContain('hover:text-neutral-12');
      expect(classes).toContain('rounded-control');
    });

    it('keeps the shared focus ring', () => {
      const classes = textLinkVariants({ density: 'inline' }).split(' ');
      expect(classes).toContain('focus-visible:ring-2');
      expect(classes).toContain('focus-visible:ring-primary-8');
    });
  });
});
