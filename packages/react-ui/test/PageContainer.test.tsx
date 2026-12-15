/**
 * Tests for PageContainer.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  PageContainer,
  pageContainerVariants,
  type ContainerSize,
} from '../src/components/PageContainer';
import { itForwardsHostProps } from './conformance';

const MAX_WIDTHS: Record<ContainerSize, string> = {
  sm: 'max-w-2xl',
  md: 'max-w-4xl',
  lg: 'max-w-6xl',
  full: 'max-w-none',
};

describe('PageContainer', () => {
  describe('sizes', () => {
    it.each(Object.entries(MAX_WIDTHS))('size=%s applies %s', (size, maxWidth) => {
      render(
        <PageContainer size={size as ContainerSize} data-testid="c">
          x
        </PageContainer>
      );
      expect(screen.getByTestId('c')).toHaveClass(maxWidth);
    });

    it('defaults to md', () => {
      render(<PageContainer data-testid="c">x</PageContainer>);
      expect(screen.getByTestId('c')).toHaveClass('max-w-4xl');
    });
  });

  describe('gutter', () => {
    // The promoted source gave `sm` a different gutter (`px-4 sm:px-6`, no
    // `md:px-8`) than the other three. Unifying it is the point of the
    // promotion: an app bar, a banner and the content column can only stay
    // aligned if they share one inset.
    it.each(Object.keys(MAX_WIDTHS) as ContainerSize[])(
      'size=%s carries the same three-step gutter',
      (size) => {
        render(
          <PageContainer size={size} data-testid="c">
            x
          </PageContainer>
        );
        const el = screen.getByTestId('c');
        expect(el).toHaveClass('px-4');
        expect(el).toHaveClass('sm:px-6');
        expect(el).toHaveClass('md:px-8');
      }
    );
  });

  describe('centering', () => {
    it('centers by default', () => {
      render(<PageContainer data-testid="c">x</PageContainer>);
      expect(screen.getByTestId('c')).toHaveClass('mx-auto');
    });

    it('centered={false} drops mx-auto', () => {
      render(
        <PageContainer centered={false} data-testid="c">
          x
        </PageContainer>
      );
      expect(screen.getByTestId('c')).not.toHaveClass('mx-auto');
    });
  });

  describe('element', () => {
    it('renders a div by default', () => {
      render(<PageContainer data-testid="c">x</PageContainer>);
      expect(screen.getByTestId('c').tagName).toBe('DIV');
    });

    // The reason `as` exists: a container is frequently the page's own <main>
    // landmark, and wrapping it in the element it wanted to BE re-introduces
    // the nesting this component removes.
    it.each(['main', 'header', 'footer', 'section', 'nav'] as const)(
      'as=%s renders that tag',
      (as) => {
        render(
          <PageContainer as={as} data-testid="c">
            x
          </PageContainer>
        );
        expect(screen.getByTestId('c').tagName).toBe(as.toUpperCase());
      }
    );
  });

  itForwardsHostProps({ render: (props) => <PageContainer {...props}>x</PageContainer> });

  it('lets a consumer override the max-width through className (tailwind-merge)', () => {
    render(
      <PageContainer size="lg" className="max-w-md" data-testid="c">
        x
      </PageContainer>
    );
    const el = screen.getByTestId('c');
    expect(el).toHaveClass('max-w-md');
    expect(el).not.toHaveClass('max-w-6xl');
  });

  it('exports a callable CVA', () => {
    expect(pageContainerVariants({ size: 'lg' })).toContain('max-w-6xl');
    expect(pageContainerVariants({ centered: false })).not.toContain('mx-auto');
  });
});
