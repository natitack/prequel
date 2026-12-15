import { describe, it, expect, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useDocumentTitle } from '../src/hooks/useDocumentTitle';
import { useRouteFocus } from '../src/hooks/useRouteFocus';

function Page({ path, mainId }: { path: string; mainId?: string }) {
  useRouteFocus(path, mainId);
  return (
    <>
      <a href="/next">Nav</a>
      <main id={mainId ?? 'main'} tabIndex={-1}>
        <input aria-label="Composer" />
      </main>
    </>
  );
}

function Title({ title, appName }: { title: string | null; appName?: string }) {
  useDocumentTitle(title, appName);
  return null;
}

describe('useRouteFocus', () => {
  it('leaves focus alone on the first render', () => {
    render(<Page path="/a" />);
    expect(document.body).toHaveFocus();
  });

  it('moves focus to main when the key changes', () => {
    const { rerender } = render(<Page path="/a" />);
    screen.getByRole('link').focus();
    rerender(<Page path="/b" />);
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('does not move focus that is already inside main', () => {
    const { rerender } = render(<Page path="/a" />);
    screen.getByRole('textbox').focus();
    rerender(<Page path="/b" />);
    expect(screen.getByRole('textbox')).toHaveFocus();
  });

  it('does nothing while the key is the same', () => {
    const { rerender } = render(<Page path="/a" />);
    screen.getByRole('link').focus();
    rerender(<Page path="/a" />);
    expect(screen.getByRole('link')).toHaveFocus();
  });

  it('follows mainId', () => {
    const { rerender } = render(<Page path="/a" mainId="thread" />);
    screen.getByRole('link').focus();
    rerender(<Page path="/b" mainId="thread" />);
    expect(screen.getByRole('main')).toHaveFocus();

    screen.getByRole('link').focus();
    rerender(<Page path="/c" mainId="thread" />);
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('leaves focus where it is when no region has the id', () => {
    function Bare({ path }: { path: string }) {
      useRouteFocus(path, 'absent');
      return <a href="/next">Nav</a>;
    }
    const { rerender } = render(<Bare path="/a" />);
    screen.getByRole('link').focus();
    rerender(<Bare path="/b" />);
    expect(screen.getByRole('link')).toHaveFocus();
  });
});

describe('useDocumentTitle', () => {
  afterEach(() => {
    document.title = '';
  });

  it('joins the screen and the app name', () => {
    render(<Title title="Settings" appName="Chat" />);
    expect(document.title).toBe('Settings · Chat');
  });

  it('is the app name alone for a null title', () => {
    render(<Title title={null} appName="Chat" />);
    expect(document.title).toBe('Chat');
  });

  it('is the title alone without an app name', () => {
    render(<Title title="Settings" />);
    expect(document.title).toBe('Settings');
  });

  it('follows a change, and leaves the title alone with nothing to say', () => {
    const { rerender } = render(<Title title="History" appName="Chat" />);
    rerender(<Title title="Settings" appName="Chat" />);
    expect(document.title).toBe('Settings · Chat');
    rerender(<Title title={null} />);
    expect(document.title).toBe('Settings · Chat');
  });
});
