/**
 * Tests for CopyButton.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { CopyButton } from '../src/components/CopyButton';

const TEXT = '## A reply\n\nWith **Markdown** in it.';

function stubClipboard(writeText: (text: string) => Promise<void>) {
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
}

/** Lets the `writeText` promise and the state update behind it settle. */
const flush = () => act(async () => {});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('CopyButton', () => {
  it('is a button named by its label, "Copy" when none is given', () => {
    const { rerender } = render(<CopyButton text={TEXT} />);
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument();
    rerender(<CopyButton text={TEXT} label="Copy reply" />);
    expect(screen.getByRole('button', { name: 'Copy reply' })).toBeInTheDocument();
  });

  it('keeps the 44px floor below md', () => {
    render(<CopyButton text={TEXT} />);
    expect(screen.getByRole('button').className).toContain('min-h-11');
  });

  it('writes the text to the clipboard and says so in a polite status', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    render(<CopyButton text={TEXT} />);

    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toBeEmptyDOMElement();

    fireEvent.click(screen.getByRole('button'));
    await flush();
    expect(writeText).toHaveBeenCalledWith(TEXT);
    expect(status).toHaveTextContent('Copied');
    // The name stays what the button does; the state is the status's to say.
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument();
  });

  it('says the copied word it is given', async () => {
    stubClipboard(() => Promise.resolve());
    render(<CopyButton text={TEXT} copiedLabel="Reply copied" />);
    fireEvent.click(screen.getByRole('button'));
    await flush();
    expect(screen.getByRole('status')).toHaveTextContent('Reply copied');
  });

  it('draws the status before the button by default, and after it with statusPosition="after"', () => {
    const { container, rerender } = render(<CopyButton text={TEXT} />);
    const order = () =>
      Array.from((container.firstElementChild as HTMLElement).children).map((child) =>
        child.getAttribute('role') === 'status' ? 'status' : child.tagName.toLowerCase()
      );
    expect(order()).toEqual(['status', 'button']);
    rerender(<CopyButton text={TEXT} statusPosition="after" />);
    expect(order()).toEqual(['button', 'status']);
  });

  it('marks its root while the copied state shows, so a consumer can keep it in view', async () => {
    stubClipboard(() => Promise.resolve());
    const { container } = render(<CopyButton text={TEXT} className="extra" />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain('extra');
    expect(root).not.toHaveAttribute('data-copied');
    fireEvent.click(screen.getByRole('button'));
    await flush();
    expect(root).toHaveAttribute('data-copied');
  });

  it('returns to the resting state after two seconds', async () => {
    vi.useFakeTimers();
    stubClipboard(() => Promise.resolve());
    render(<CopyButton text={TEXT} />);

    fireEvent.click(screen.getByRole('button'));
    await flush();
    expect(screen.getByRole('status')).toHaveTextContent('Copied');
    act(() => {
      vi.advanceTimersByTime(1999);
    });
    expect(screen.getByRole('status')).toHaveTextContent('Copied');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('copies the text it holds at the click, not the text it was first given', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    const { rerender } = render(<CopyButton text="first" />);
    rerender(<CopyButton text="second" />);
    fireEvent.click(screen.getByRole('button'));
    await flush();
    expect(writeText).toHaveBeenCalledExactlyOnceWith('second');
  });

  it('claims nothing when the clipboard API is missing or the write is refused', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined });
    const { unmount } = render(<CopyButton text={TEXT} />);
    fireEvent.click(screen.getByRole('button'));
    await flush();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    unmount();

    stubClipboard(() => Promise.reject(new Error('denied')));
    render(<CopyButton text={TEXT} />);
    fireEvent.click(screen.getByRole('button'));
    await flush();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('does not update state after unmount', async () => {
    vi.useFakeTimers();
    stubClipboard(() => Promise.resolve());
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { unmount } = render(<CopyButton text={TEXT} />);
    fireEvent.click(screen.getByRole('button'));
    await flush();
    unmount();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
