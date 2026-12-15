/**
 * Tests for CodeBlock.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { CodeBlock, codeBlockVariants } from '../src/components/CodeBlock';

const CODE = 'const answer = 42;\nconsole.info(answer);';

function stubClipboard(writeText: (text: string) => Promise<void>) {
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
}

const copyButton = () => screen.getByRole('button', { name: 'Copy code' });

/** Lets the `writeText` promise and the state update behind it settle. */
const flush = () => act(async () => {});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('CodeBlock', () => {
  it('renders the code verbatim inside <pre><code>', () => {
    const { container } = render(<CodeBlock code={CODE} />);
    const code = container.querySelector('pre > code');
    expect(code?.textContent).toBe(CODE);
  });

  it('renders markup in the code as text, never as elements', () => {
    const markup = '<img src=x onerror=alert(1)>';
    const { container } = render(<CodeBlock code={markup} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('code')?.textContent).toBe(markup);
  });

  it('shows the language label only when given', () => {
    const { rerender } = render(<CodeBlock code={CODE} language="typescript" />);
    expect(screen.getByText('typescript')).toBeInTheDocument();
    rerender(<CodeBlock code={CODE} />);
    expect(screen.queryByText('typescript')).not.toBeInTheDocument();
  });

  it('scrolls long lines inside the block by default', () => {
    const { container } = render(<CodeBlock code={CODE} />);
    const pre = container.querySelector('pre') as HTMLElement;
    expect(pre.className).toContain('overflow-auto');
    expect(pre.className).not.toContain('whitespace-pre-wrap');
  });

  it('wraps long lines instead when wrap is set', () => {
    const { container } = render(<CodeBlock code={CODE} wrap />);
    expect((container.querySelector('pre') as HTMLElement).className).toContain(
      'whitespace-pre-wrap'
    );
  });

  it('merges className onto the block', () => {
    const { container } = render(<CodeBlock code={CODE} className="max-h-80" />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain('max-h-80');
    expect(root.className).toContain('rounded-surface');
  });

  describe('copy', () => {
    it('writes the code to the clipboard and announces it politely', async () => {
      const writeText = vi.fn(() => Promise.resolve());
      stubClipboard(writeText);
      render(<CodeBlock code={CODE} />);

      const status = screen.getByRole('status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status).toBeEmptyDOMElement();

      fireEvent.click(copyButton());
      await flush();
      expect(writeText).toHaveBeenCalledWith(CODE);
      expect(status).toHaveTextContent('Copied');
    });

    it('returns to the resting state after two seconds', async () => {
      vi.useFakeTimers();
      stubClipboard(() => Promise.resolve());
      render(<CodeBlock code={CODE} />);

      fireEvent.click(copyButton());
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

    it('shows nothing new when the clipboard API is missing', async () => {
      vi.stubGlobal('navigator', { ...navigator, clipboard: undefined });
      render(<CodeBlock code={CODE} />);
      fireEvent.click(copyButton());
      await flush();
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
    });

    it('shows nothing new when the write is refused', async () => {
      stubClipboard(() => Promise.reject(new Error('denied')));
      render(<CodeBlock code={CODE} />);
      fireEvent.click(copyButton());
      await flush();
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
    });

    it('does not update state after unmount', async () => {
      vi.useFakeTimers();
      stubClipboard(() => Promise.resolve());
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { unmount } = render(<CodeBlock code={CODE} />);
      fireEvent.click(copyButton());
      await flush();
      unmount();
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(error).not.toHaveBeenCalled();
      error.mockRestore();
    });
  });

  it('exports a callable CVA', () => {
    expect(codeBlockVariants()).toContain('bg-surface-chrome');
  });
});
