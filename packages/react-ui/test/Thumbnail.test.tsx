import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FileText } from 'lucide-react';
import { Thumbnail } from '../src/components/Thumbnail';

describe('Thumbnail', () => {
  it('draws the picture lazily, in the frame the caller sized', () => {
    const { container } = render(<Thumbnail src="/a.png" alt="A chart" className="size-12" />);
    const picture = screen.getByRole('img', { name: 'A chart' });
    expect(picture).toHaveAttribute('loading', 'lazy');
    expect(container.firstElementChild).toHaveClass('size-12');
    expect(picture).toHaveClass('object-cover');
  });

  it('keeps the whole picture when asked to contain it', () => {
    render(<Thumbnail src="/a.png" alt="A chart" fit="contain" />);
    expect(screen.getByRole('img')).toHaveClass('object-contain');
  });

  it('draws the fallback for no picture and for one that will not load', () => {
    const { container, rerender } = render(<Thumbnail src={undefined} fallback={FileText} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
    rerender(<Thumbnail src="/a.png" fallback={FileText} />);
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('tries again for a new picture after one failed', () => {
    const { container, rerender } = render(<Thumbnail src="/a.png" />);
    fireEvent.error(container.querySelector('img')!);
    rerender(<Thumbnail src="/b.png" />);
    expect(container.querySelector('img')).toHaveAttribute('src', '/b.png');
  });

  it('is a named button when it can be opened, and stays one after a failure', () => {
    const onClick = vi.fn();
    const { container } = render(<Thumbnail src="/a.png" onClick={onClick} label="Open a.png" />);
    fireEvent.error(container.querySelector('img')!);
    fireEvent.click(screen.getByRole('button', { name: 'Open a.png' }));
    expect(onClick).toHaveBeenCalledOnce();
  });
});
