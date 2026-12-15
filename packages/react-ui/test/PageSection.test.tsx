/**
 * Tests for PageSection.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PageSection, pageSectionVariants, type SectionSize } from '../src/components/PageSection';
import { itForwardsHostProps } from './conformance';

const PADDING: Record<Exclude<SectionSize, 'none'>, string[]> = {
  sm: ['py-4', 'sm:py-6'],
  md: ['py-6', 'sm:py-8', 'md:py-12'],
  lg: ['py-8', 'sm:py-12', 'md:py-16'],
};

describe('PageSection', () => {
  describe('sizes', () => {
    it.each(Object.entries(PADDING))('size=%s applies its rhythm', (size, classes) => {
      render(
        <PageSection size={size as SectionSize} data-testid="s">
          x
        </PageSection>
      );
      const el = screen.getByTestId('s');
      for (const cls of classes) expect(el).toHaveClass(cls);
    });

    it('defaults to md', () => {
      render(<PageSection data-testid="s">x</PageSection>);
      expect(screen.getByTestId('s')).toHaveClass('py-6');
    });

    it('size=none emits no padding at all', () => {
      render(
        <PageSection size="none" data-testid="s">
          x
        </PageSection>
      );
      expect(screen.getByTestId('s').className.trim()).toBe('');
    });
  });

  describe('element', () => {
    it('renders a div by default — changing every promoted call site would be a regression', () => {
      render(<PageSection data-testid="s">x</PageSection>);
      expect(screen.getByTestId('s').tagName).toBe('DIV');
    });

    it.each(['section', 'article', 'main'] as const)('as=%s renders that tag', (as) => {
      render(
        <PageSection as={as} data-testid="s">
          x
        </PageSection>
      );
      expect(screen.getByTestId('s').tagName).toBe(as.toUpperCase());
    });
  });

  itForwardsHostProps({ render: (props) => <PageSection {...props}>x</PageSection> });

  it('exports a callable CVA', () => {
    expect(pageSectionVariants({ size: 'lg' })).toContain('md:py-16');
    expect(pageSectionVariants({ size: 'none' })).toBe('');
  });
});
