import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Lightbox } from '../src/components/Lightbox';

describe('Lightbox', () => {
  it('is a dialog named by its title, showing the picture and its actions', () => {
    render(
      <Lightbox
        open
        onOpenChange={() => {}}
        title="out/chart.png"
        src="/a.png"
        actions={<a href="/a.png">Open the file</a>}
      />
    );
    expect(screen.getByRole('dialog', { name: 'out/chart.png' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'out/chart.png' })).toHaveAttribute('src', '/a.png');
    expect(screen.getByRole('link', { name: 'Open the file' })).toBeInTheDocument();
  });

  it('shows its children in place of a picture', () => {
    render(
      <Lightbox open onOpenChange={() => {}} title="notes.txt">
        <pre>Some text</pre>
      </Lightbox>
    );
    expect(screen.getByText('Some text')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('draws nothing closed, and says when it is dismissed', async () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(
      <Lightbox open={false} onOpenChange={onOpenChange} title="a.png" src="/a.png" />
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    rerender(<Lightbox open onOpenChange={onOpenChange} title="a.png" src="/a.png" />);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onOpenChange.mock.calls[0][0]).toBe(false);
  });

  it('steps through a gallery from the buttons under it, which keep their place at an end', async () => {
    const onPrevious = vi.fn();
    const onNext = vi.fn();
    const { rerender } = render(
      <Lightbox
        open
        onOpenChange={() => {}}
        title="k1"
        src="/k1.webp"
        onNext={onNext}
        position="1 of 3"
      />
    );
    expect(screen.getByText('1 of 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onNext).toHaveBeenCalledOnce();
    rerender(
      <Lightbox
        open
        onOpenChange={() => {}}
        title="k3"
        src="/k3.webp"
        onPrevious={onPrevious}
        position="3 of 3"
      />
    );
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(onPrevious).toHaveBeenCalledOnce();
  });

  it('steps with the arrow keys', () => {
    const onPrevious = vi.fn();
    const onNext = vi.fn();
    render(
      <Lightbox
        open
        onOpenChange={() => {}}
        title="k2"
        src="/k2.webp"
        onPrevious={onPrevious}
        onNext={onNext}
        position="2 of 3"
      />
    );
    const next = screen.getByRole('button', { name: 'Next' });
    fireEvent.keyDown(next, { key: 'ArrowRight' });
    fireEvent.keyDown(next, { key: 'ArrowLeft' });
    expect(onNext).toHaveBeenCalled();
    expect(onPrevious).toHaveBeenCalled();
  });

  it('has no stepper alone', () => {
    render(<Lightbox open onOpenChange={() => {}} title="a.png" src="/a.png" />);
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
  });

  it('draws a picture over its small copy, which is hidden from a screen reader', () => {
    render(
      <Lightbox open onOpenChange={() => {}} title="final.png">
        <Lightbox.Picture src="/final.png" alt="final.png" placeholder="/thumbs/final.png" />
      </Lightbox>
    );
    expect(screen.getByRole('img', { name: 'final.png' })).toHaveAttribute('src', '/final.png');
    expect(screen.getAllByRole('img')).toHaveLength(1);
  });
});
