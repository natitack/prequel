/**
 * Tests for ToastProvider. The live region must exist before the first message, or screen
 * readers may not announce it, so the first test pins that. `useRealTimers()` in afterEach matters:
 * the `vmThreads` pool shares module state across test files.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useEffect, useRef, useState } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  ToastProvider,
  useToast,
  toastVariants,
  type ToastOptions,
} from '../src/components/ToastProvider';
import { Z_TOAST } from '../src/lib/z-index';
import { installPortalRoot } from '../src/test-setup';
import { describeOverlay } from './overlay';

/** A button that fires the given toasts; the app-facing shape of the API. */
function Fire({ toasts, label = 'Fire' }: { toasts: ToastOptions[]; label?: string }) {
  const { toast } = useToast();
  return (
    <button
      type="button"
      onClick={() => {
        for (const options of toasts) toast(options);
      }}
    >
      {label}
    </button>
  );
}

function setup(ui: React.ReactNode, providerProps: Record<string, unknown> = {}) {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  return { user, ...render(<ToastProvider {...providerProps}>{ui}</ToastProvider>) };
}

installPortalRoot();

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('ToastProvider', () => {
  describe('the live region', () => {
    it('exists before any toast does', () => {
      render(
        <ToastProvider>
          <div>App</div>
        </ToastProvider>
      );

      // A region created in the same commit as its first message is not reliably announced.
      const region = screen.getByRole('region', { name: 'Notifications' });
      expect(region).toBeInTheDocument();
      expect(region).toHaveAttribute('aria-live', 'polite');
      expect(region).toHaveAttribute('aria-atomic', 'false');
    });

    it('merges className onto the viewport (bottom-nav clearance)', () => {
      render(
        <ToastProvider className="pb-20">
          <div>App</div>
        </ToastProvider>
      );

      const viewport = document.querySelector<HTMLElement>('[data-toast-viewport]');
      expect(viewport?.className).toContain('pb-20');
    });
  });

  describeOverlay({
    render: () => (
      <ToastProvider>
        <div>App</div>
      </ToastProvider>
    ),
    popup: () => document.querySelector('[data-toast-viewport]'),
    zIndex: Z_TOAST,
  });

  describe('announcing', () => {
    it('shows a toast with its title and description', async () => {
      const { user } = setup(
        <Fire toasts={[{ title: 'Logged 5 planned sets', description: 'Upper A' }]} />
      );

      await user.click(screen.getByRole('button', { name: 'Fire' }));

      const toast = await screen.findByRole('dialog', { name: 'Logged 5 planned sets' });
      expect(toast).toHaveAttribute('aria-modal', 'false');
      expect(screen.getByText('Upper A')).toBeInTheDocument();
    });

    it('does not steal focus', async () => {
      const { user } = setup(<Fire toasts={[{ title: 'Copied Jul 30' }]} />);
      const trigger = screen.getByRole('button', { name: 'Fire' });

      await user.click(trigger);
      await screen.findByRole('dialog', { name: 'Copied Jul 30' });

      // A confirmation must never take focus off what the user is doing.
      expect(document.activeElement).toBe(trigger);
    });

    it('gives an error the assertive channel, and nothing else', async () => {
      const { user } = setup(
        <Fire toasts={[{ title: 'Save failed', variant: 'error' }]} label="Fail" />
      );

      await user.click(screen.getByRole('button', { name: 'Fail' }));

      // An error uses the assertive channel: a hidden role="alert" mirror carries the text,
      // and the visible copy is aria-hidden, so the mirror is what gets asserted.
      await waitFor(() => {
        expect(document.querySelector('[role="alert"]')?.textContent).toContain('Save failed');
      });

      // The text appears twice on purpose: the hidden mirror and the aria-hidden visible copy.
      const visibleTitle = screen
        .getAllByText('Save failed')
        .find((node) => node.getAttribute('data-type') === 'error');
      expect(visibleTitle?.closest('[aria-hidden="true"]')).not.toBeNull();
    });

    it('leaves a confirmation polite', async () => {
      const { user } = setup(<Fire toasts={[{ title: 'Bench Press added to today' }]} />);

      await user.click(screen.getByRole('button', { name: 'Fire' }));
      await screen.findByRole('dialog', { name: 'Bench Press added to today' });

      expect(document.querySelector('[role="alert"]')).toBeNull();
    });
  });

  describe('dismissal', () => {
    it('auto-dismisses after the window', async () => {
      const { user } = setup(<Fire toasts={[{ title: 'Copied Jul 30' }]} />);

      await user.click(screen.getByRole('button', { name: 'Fire' }));
      await screen.findByRole('dialog', { name: 'Copied Jul 30' });

      await vi.advanceTimersByTimeAsync(5000);

      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'Copied Jul 30' })).not.toBeInTheDocument();
      });
    });

    it('never auto-dismisses at timeout 0', async () => {
      const { user } = setup(<Fire toasts={[{ title: 'Pinned' }]} />, { timeout: 0 });

      await user.click(screen.getByRole('button', { name: 'Fire' }));
      await screen.findByRole('dialog', { name: 'Pinned' });

      await vi.advanceTimersByTimeAsync(60_000);

      expect(screen.getByRole('dialog', { name: 'Pinned' })).toBeInTheDocument();
    });

    it('honours a per-toast timeout over the provider default', async () => {
      const { user } = setup(<Fire toasts={[{ title: 'Brief', timeout: 1000 }]} />);

      await user.click(screen.getByRole('button', { name: 'Fire' }));
      await screen.findByRole('dialog', { name: 'Brief' });

      await vi.advanceTimersByTimeAsync(1000);

      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'Brief' })).not.toBeInTheDocument();
      });
    });

    it('exposes Dismiss only once the toast is reached', async () => {
      const { user } = setup(<Fire toasts={[{ title: 'Copied Jul 30' }]} />, { timeout: 0 });

      await user.click(screen.getByRole('button', { name: 'Fire' }));
      const toast = await screen.findByRole('dialog', { name: 'Copied Jul 30' });

      // The close button stays aria-hidden until the viewport is hovered or focused, by design.
      // A screen reader already reads the message, so a button in the tree would repeat it.
      expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();

      toast.focus();

      const dismiss = await screen.findByRole('button', { name: 'Dismiss' });
      await user.click(dismiss);

      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'Copied Jul 30' })).not.toBeInTheDocument();
      });
    });

    it('closes a focused toast on Escape', async () => {
      const { user } = setup(<Fire toasts={[{ title: 'Copied Jul 30' }]} />, { timeout: 0 });

      await user.click(screen.getByRole('button', { name: 'Fire' }));
      const toast = await screen.findByRole('dialog', { name: 'Copied Jul 30' });

      toast.focus();
      await user.keyboard('{Escape}');

      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'Copied Jul 30' })).not.toBeInTheDocument();
      });
    });
  });

  describe('an action', () => {
    it('offers one thing to do, runs it and closes the toast', async () => {
      const undo = vi.fn();
      const { user } = setup(
        <Fire
          toasts={[{ title: 'Conversation archived', action: { label: 'Undo', onClick: undo } }]}
        />,
        { timeout: 0 }
      );

      await user.click(screen.getByRole('button', { name: 'Fire' }));
      const toast = await screen.findByRole('dialog', { name: 'Conversation archived' });
      await user.click(within(toast).getByRole('button', { name: 'Undo' }));

      expect(undo).toHaveBeenCalledOnce();
      await waitFor(() => {
        expect(
          screen.queryByRole('dialog', { name: 'Conversation archived' })
        ).not.toBeInTheDocument();
      });
    });

    it('draws no action button for a toast fired without one', async () => {
      const { user } = setup(<Fire toasts={[{ title: 'Saved' }]} />, { timeout: 0 });

      await user.click(screen.getByRole('button', { name: 'Fire' }));
      const toast = await screen.findByRole('dialog', { name: 'Saved' });
      toast.focus();

      await screen.findByRole('button', { name: 'Dismiss' });
      expect(within(toast).getAllByRole('button')).toHaveLength(1);
    });
  });

  describe('the queue', () => {
    it('shows several at once', async () => {
      const { user } = setup(
        <Fire toasts={[{ title: 'First' }, { title: 'Second' }, { title: 'Third' }]} />,
        { timeout: 0 }
      );

      await user.click(screen.getByRole('button', { name: 'Fire' }));

      await waitFor(() => {
        expect(screen.getAllByRole('dialog')).toHaveLength(3);
      });
    });

    it('marks an over-limit toast limited rather than deleting its text', async () => {
      const { user } = setup(
        <Fire
          toasts={[
            { title: 'First' },
            { title: 'Second' },
            { title: 'Third' },
            { title: 'Fourth' },
          ]}
        />,
        { timeout: 0 }
      );

      await user.click(screen.getByRole('button', { name: 'Fire' }));

      // The oldest fades visually, but its text stays in the live region for screen readers.
      await waitFor(() => {
        expect(document.querySelector('[data-limited]')).not.toBeNull();
      });
      expect(screen.getByText('First')).toBeInTheDocument();
    });
  });

  describe('the API', () => {
    it('returns an id that dismiss() can close', async () => {
      function ByIdHarness() {
        const { toast, dismiss } = useToast();
        const [id, setId] = useState<string | null>(null);
        return (
          <>
            <button type="button" onClick={() => setId(toast({ title: 'Targeted' }))}>
              Fire
            </button>
            <button type="button" onClick={() => id !== null && dismiss(id)}>
              Close it
            </button>
            <span data-testid="id-kind">{typeof id}</span>
          </>
        );
      }
      const { user } = setup(<ByIdHarness />, { timeout: 0 });

      await user.click(screen.getByRole('button', { name: 'Fire' }));
      await screen.findByRole('dialog', { name: 'Targeted' });
      expect(screen.getByTestId('id-kind')).toHaveTextContent('string');

      await user.click(screen.getByRole('button', { name: 'Close it' }));

      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'Targeted' })).not.toBeInTheDocument();
      });
    });

    it('updates in place when the same id is re-fired', async () => {
      function Rerun() {
        const { toast } = useToast();
        return (
          <>
            <button type="button" onClick={() => toast({ id: 'sync', title: 'Syncing' })}>
              Start
            </button>
            <button type="button" onClick={() => toast({ id: 'sync', title: 'Synced' })}>
              Finish
            </button>
          </>
        );
      }
      const { user } = setup(<Rerun />, { timeout: 0 });

      await user.click(screen.getByRole('button', { name: 'Start' }));
      await screen.findByRole('dialog', { name: 'Syncing' });

      await user.click(screen.getByRole('button', { name: 'Finish' }));

      await waitFor(() => {
        expect(screen.getByRole('dialog', { name: 'Synced' })).toBeInTheDocument();
      });
      expect(screen.getAllByRole('dialog')).toHaveLength(1);
    });

    it('throws when useToast is called outside a provider', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});

      expect(() => render(<Fire toasts={[{ title: 'nope' }]} />)).toThrow(
        'useToast must be used within a ToastProvider'
      );

      error.mockRestore();
    });

    it('keeps toast() referentially stable across a fired toast, so a mount-once effect does not loop', async () => {
      // `toast()` must stay stable across toast changes, or a mount-once effect re-runs forever.
      // The toast must render, not throw, so asserting it appears is the regression signal.
      const identities = new Set<unknown>();
      function FireOnMount() {
        const { toast } = useToast();
        const fired = useRef(false);
        identities.add(toast);
        useEffect(() => {
          if (fired.current) return;
          fired.current = true;
          toast({ id: 'once', title: 'Fired once' });
        }, [toast]);
        return null;
      }

      setup(<FireOnMount />, { timeout: 0 });

      await screen.findByRole('dialog', { name: 'Fired once' });
      expect(identities.size).toBe(1);
    });
  });
});

// These assert the tokens the cva guarantees for each variant — never the ordered string.
describe('Toast design-language class strings', () => {
  for (const variant of ['accent', 'warning', 'error'] as const) {
    it(`paints the toast with its variant's own surface: ${variant}`, () => {
      const classes = toastVariants({ variant });
      expect(classes).toContain(variantToken[variant]);
      expect(classes).toContain('shadow-overlay');
    });
  }
  it('falls back to the accent surface when no variant is passed', () => {
    expect(toastVariants()).toContain('bg-primary-3');
  });
});

const variantToken = {
  accent: 'bg-primary-3',
  warning: 'bg-warning-3',
  error: 'bg-destructive-3',
} as const;
