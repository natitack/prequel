/**
 * Tests for Chip.
 */
import { describe, it, expect, vi } from 'vitest';
import { createRef } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { Wrench } from 'lucide-react';
import { Chip, chipVariants } from '../src/components/Chip';
import { Menu } from '../src/components/Menu';

describe('Chip', () => {
  it('is a button named by its words, of type button so it never submits a form', () => {
    render(<Chip>Pace</Chip>);
    const chip = screen.getByRole('button', { name: 'Pace' });
    expect(chip).toHaveAttribute('type', 'button');
    expect(chip).not.toHaveAttribute('aria-pressed');
  });

  it('is a toggle with pressed: aria-pressed, and the selected surface while on', () => {
    const { rerender } = render(<Chip pressed={false}>Reasoning</Chip>);
    const chip = screen.getByRole('button', { name: 'Reasoning' });
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    expect(chip.className).toContain('bg-transparent');

    rerender(<Chip pressed>Reasoning</Chip>);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(chip.className).toContain('bg-surface-control');
  });

  it('draws a glyph, hidden from assistive tech, and a chevron when it opens something', () => {
    const { container } = render(
      <Chip icon={Wrench} chevron aria-label="Tools, 2 of 3 on">
        Tools 2
      </Chip>
    );
    const glyphs = container.querySelectorAll('svg');
    expect(glyphs).toHaveLength(2);
    glyphs.forEach((glyph) => expect(glyph).toHaveAttribute('aria-hidden', 'true'));
    expect(screen.getByRole('button', { name: 'Tools, 2 of 3 on' })).toBeInTheDocument();
  });

  it("draws the chevron from md up only with chevron='md'", () => {
    const { container } = render(<Chip chevron="md">Medium</Chip>);
    expect(container.querySelector('svg')).toHaveClass('hidden', 'md:block');
  });

  it('accepts a node as the icon, and no words', () => {
    render(<Chip icon={<span data-testid="glyph" />} aria-label="More" />);
    expect(screen.getByTestId('glyph')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More' }).querySelector('.truncate')).toBeNull();
  });

  it('marks a pressed chip with a check, unless it has a glyph of its own or opts out', () => {
    const { container, rerender } = render(<Chip pressed={false}>Images</Chip>);
    expect(container.querySelector('svg')).toBeNull();
    rerender(<Chip pressed>Images</Chip>);
    expect(container.querySelectorAll('svg')).toHaveLength(1);
    rerender(
      <Chip pressed icon={null}>
        $$
      </Chip>
    );
    expect(container.querySelector('svg')).toBeNull();
    rerender(
      <Chip pressed icon={<span data-testid="own" />}>
        Reasoning
      </Chip>
    );
    expect(screen.getByTestId('own')).toBeInTheDocument();
    expect(container.querySelector('svg')).toBeNull();
  });

  it('draws a small chip as a 32px face inside a 44px button, pressed on the face', () => {
    render(
      <Chip size="sm" pressed className="extra">
        Files
      </Chip>
    );
    const button = screen.getByRole('button', { name: 'Files' });
    expect(button).toHaveClass('min-h-11', 'min-w-11', 'md:min-h-0', 'extra');
    expect(button).toHaveClass('pointer-coarse:min-h-11', 'pointer-coarse:min-w-11');
    const face = button.firstElementChild!;
    expect(face).toHaveClass('min-h-8', 'md:min-h-7', 'pointer-coarse:min-h-8');
    expect(face).toHaveClass('bg-surface-control', 'border-neutral-11');
  });

  it('keeps the 44px floor below md and on a coarse pointer at both sizes', () => {
    expect(chipVariants({ size: 'sm' })).toContain('min-h-11');
    expect(chipVariants({ size: 'sm' })).toContain('md:min-h-7 pointer-coarse:min-h-11');
    expect(chipVariants({ size: 'md' })).toContain('md:min-h-8 pointer-coarse:min-h-11');
  });

  it.each(['sm', 'md'] as const)(
    'draws `trailing` after the words and outside their truncation, before the chevron (%s)',
    (size) => {
      render(
        <Chip size={size} chevron trailing={<span data-testid="count">12</span>}>
          A folder with a name far too long to fit
        </Chip>
      );
      const count = screen.getByTestId('count');
      const holder = count.parentElement!;
      const label = screen.getByText('A folder with a name far too long to fit');
      expect(label).toHaveClass('truncate');
      expect(label.contains(count)).toBe(false);
      expect(holder).toHaveClass('shrink-0', 'tabular-nums');
      expect(label.nextElementSibling).toBe(holder);
      expect(holder.nextElementSibling?.tagName.toLowerCase()).toBe('svg');
      expect(screen.getByRole('button')).toHaveAccessibleName(
        'A folder with a name far too long to fit 12'
      );
    }
  );

  it('draws no trailing slot without one', () => {
    const { container } = render(<Chip>Pace</Chip>);
    expect(container.querySelector('.tabular-nums')).toBeNull();
  });

  it('passes clicks, disabled and a ref through', () => {
    const onClick = vi.fn();
    const ref = createRef<HTMLButtonElement>();
    const { rerender } = render(
      <Chip ref={ref} onClick={onClick}>
        Volume
      </Chip>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Volume' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(ref.current).toBe(screen.getByRole('button', { name: 'Volume' }));

    rerender(
      <Chip ref={ref} onClick={onClick} disabled>
        Volume
      </Chip>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Volume' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is a menu trigger as the child of Menu.Trigger', async () => {
    render(
      <Menu>
        <Menu.Trigger>
          <Chip chevron>Sort</Chip>
        </Menu.Trigger>
        <Menu.Content>
          <Menu.Item>Newest</Menu.Item>
        </Menu.Content>
      </Menu>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sort' }));
    expect(await screen.findByRole('menuitem', { name: 'Newest' })).toBeInTheDocument();
  });
});
