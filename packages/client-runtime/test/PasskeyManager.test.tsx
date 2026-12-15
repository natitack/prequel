import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { PasskeyManager } from '../src/auth-ui/index.js';
import type { PasskeyClient, PasskeyManagerProps, PasskeyRecord } from '../src/auth-ui/index.js';

interface MockPasskeyClient {
  passkey: {
    listUserPasskeys: ReturnType<typeof vi.fn>;
    addPasskey: ReturnType<typeof vi.fn>;
    updatePasskey: ReturnType<typeof vi.fn>;
    deletePasskey: ReturnType<typeof vi.fn>;
  };
}

function makeAuth(listData: PasskeyRecord[] = []): MockPasskeyClient {
  return {
    passkey: {
      listUserPasskeys: vi.fn().mockResolvedValue({ data: listData }),
      addPasskey: vi.fn().mockResolvedValue(undefined),
      updatePasskey: vi.fn().mockResolvedValue({}),
      deletePasskey: vi.fn().mockResolvedValue({}),
    },
  };
}

function renderManager(auth: MockPasskeyClient, props: Partial<PasskeyManagerProps> = {}) {
  return render(
    <PasskeyManager auth={auth as unknown as PasskeyClient} isAuthenticated {...props} />
  );
}

const pk = (id: string, name: string): PasskeyRecord => ({
  id,
  name,
  createdAt: '2026-01-01T00:00:00.000Z',
});

beforeEach(() => vi.clearAllMocks());

describe('PasskeyManager', () => {
  it('shows a sign-in notice when not authenticated', () => {
    renderManager(makeAuth(), { isAuthenticated: false });
    expect(screen.getByText(/sign in to manage your security settings/i)).toBeInTheDocument();
  });

  it('is headed "Security" at level 3 by default, over a "Passkeys" subhead', async () => {
    renderManager(makeAuth([]));
    expect(screen.getByRole('heading', { level: 3, name: 'Security' })).toBeInTheDocument();
    expect(screen.getByText('Passkeys')).toBeInTheDocument();
    await screen.findByText(/no passkeys registered/i);
  });

  it('takes its heading level from the page, and does not say a title twice', async () => {
    renderManager(makeAuth([]), { title: 'Passkeys', headingLevel: 2 });
    expect(screen.getByRole('heading', { level: 2, name: 'Passkeys' })).toBeInTheDocument();
    expect(screen.getAllByText('Passkeys')).toHaveLength(1);
    expect(screen.getByText('Biometric or security key sign-in')).toBeInTheDocument();
    await screen.findByText(/no passkeys registered/i);
  });

  it('lists the user passkeys once loaded', async () => {
    const auth = makeAuth([pk('1', 'MacBook Pro')]);
    renderManager(auth);
    expect(await screen.findByText('MacBook Pro')).toBeInTheDocument();
    expect(auth.passkey.listUserPasskeys).toHaveBeenCalledTimes(1);
  });

  it('renders the empty state when there are no passkeys', async () => {
    renderManager(makeAuth([]));
    expect(await screen.findByText(/no passkeys registered/i)).toBeInTheDocument();
  });

  it('registers a new passkey with a name, refetches, and fires onChange', async () => {
    const auth = makeAuth([]);
    const onChange = vi.fn();
    renderManager(auth, { onChange });
    await screen.findByText(/no passkeys registered/i);

    fireEvent.change(screen.getByPlaceholderText(/name \(e\.g\., macbook pro\)/i), {
      target: { value: 'Phone' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add passkey' }));

    await waitFor(() => expect(auth.passkey.addPasskey).toHaveBeenCalledWith({ name: 'Phone' }));
    expect(onChange).toHaveBeenCalled();
    // initial load + refetch after add
    await waitFor(() => expect(auth.passkey.listUserPasskeys).toHaveBeenCalledTimes(2));
  });

  it('renames a passkey via updatePasskey', async () => {
    const auth = makeAuth([pk('1', 'Old Name'), pk('2', 'Second')]);
    renderManager(auth);
    await screen.findByText('Old Name');

    fireEvent.click(screen.getByRole('button', { name: 'Rename Old Name' }));
    const input = screen.getByDisplayValue('Old Name');
    fireEvent.change(input, { target: { value: 'New Name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(auth.passkey.updatePasskey).toHaveBeenCalledWith({ id: '1', name: 'New Name' })
    );
  });

  it('deletes a passkey after confirm when more than one exists', async () => {
    const auth = makeAuth([pk('1', 'One'), pk('2', 'Two')]);
    renderManager(auth);
    await screen.findByText('One');

    fireEvent.click(screen.getByRole('button', { name: 'Delete One' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete passkey' }));

    await waitFor(() => expect(auth.passkey.deletePasskey).toHaveBeenCalledWith({ id: '1' }));
  });

  it('disables delete for the only passkey and says why in visible, described text', async () => {
    const auth = makeAuth([pk('1', 'Only One')]);
    renderManager(auth);
    await screen.findByText('Only One');

    const deleteBtn = screen.getByRole('button', { name: 'Delete Only One' });
    expect(deleteBtn).toBeDisabled();
    expect(deleteBtn).not.toHaveAttribute('title');
    const reason = screen.getByText('You cannot delete your only passkey. Add another one first.');
    expect(deleteBtn).toHaveAttribute('aria-describedby', reason.id);
    expect(deleteBtn).toHaveAccessibleDescription(
      'You cannot delete your only passkey. Add another one first.'
    );
    expect(auth.passkey.deletePasskey).not.toHaveBeenCalled();
  });

  it('surfaces a load error', async () => {
    const auth = makeAuth();
    auth.passkey.listUserPasskeys.mockResolvedValueOnce({ error: 'boom' });
    renderManager(auth);
    expect(await screen.findByText(/failed to load passkeys/i)).toBeInTheDocument();
  });

  it('surfaces a load exception (list throws)', async () => {
    const auth = makeAuth();
    auth.passkey.listUserPasskeys.mockRejectedValueOnce(new Error('down'));
    renderManager(auth);
    expect(await screen.findByText(/failed to load passkeys/i)).toBeInTheDocument();
  });

  it('ignores a non-array data payload without crashing the render', async () => {
    // A malformed response (e.g. an E2E mock returning `{}`) must not make
    // `passkeys.map` throw and tear down the page — it stays the empty state.
    const auth = makeAuth();
    auth.passkey.listUserPasskeys.mockResolvedValueOnce({ data: {} });
    renderManager(auth);
    expect(await screen.findByText(/no passkeys registered/i)).toBeInTheDocument();
  });

  it('registers without a name, passing name: undefined', async () => {
    const auth = makeAuth([]);
    renderManager(auth);
    await screen.findByText(/no passkeys registered/i);
    fireEvent.click(screen.getByRole('button', { name: 'Add passkey' }));
    await waitFor(() => expect(auth.passkey.addPasskey).toHaveBeenCalledWith({ name: undefined }));
  });

  it('surfaces an add error', async () => {
    const auth = makeAuth([]);
    auth.passkey.addPasskey.mockResolvedValueOnce({ error: 'nope' });
    renderManager(auth);
    await screen.findByText(/no passkeys registered/i);
    fireEvent.click(screen.getByRole('button', { name: 'Add passkey' }));
    expect(await screen.findByText(/failed to register passkey/i)).toBeInTheDocument();
  });

  it('surfaces an add exception (addPasskey throws)', async () => {
    const auth = makeAuth([]);
    auth.passkey.addPasskey.mockRejectedValueOnce(new Error('boom'));
    renderManager(auth);
    await screen.findByText(/no passkeys registered/i);
    fireEvent.click(screen.getByRole('button', { name: 'Add passkey' }));
    expect(await screen.findByText(/failed to register passkey/i)).toBeInTheDocument();
  });

  it('renames a passkey via the Enter key', async () => {
    const auth = makeAuth([pk('1', 'Old'), pk('2', 'Second')]);
    renderManager(auth);
    await screen.findByText('Old');
    fireEvent.click(screen.getByRole('button', { name: 'Rename Old' }));
    const input = screen.getByDisplayValue('Old');
    fireEvent.change(input, { target: { value: 'Renamed' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() =>
      expect(auth.passkey.updatePasskey).toHaveBeenCalledWith({ id: '1', name: 'Renamed' })
    );
  });

  it('cancels a rename via the Escape key', async () => {
    const auth = makeAuth([pk('1', 'Old'), pk('2', 'Second')]);
    renderManager(auth);
    await screen.findByText('Old');
    fireEvent.click(screen.getByRole('button', { name: 'Rename Old' }));
    fireEvent.keyDown(screen.getByDisplayValue('Old'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByDisplayValue('Old')).not.toBeInTheDocument());
    expect(auth.passkey.updatePasskey).not.toHaveBeenCalled();
  });

  it('cancels a rename via the cancel button', async () => {
    const auth = makeAuth([pk('1', 'Old'), pk('2', 'Second')]);
    renderManager(auth);
    await screen.findByText('Old');
    fireEvent.click(screen.getByRole('button', { name: 'Rename Old' }));
    expect(screen.getByDisplayValue('Old')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByDisplayValue('Old')).not.toBeInTheDocument());
  });

  it('surfaces a rename error', async () => {
    const auth = makeAuth([pk('1', 'Old'), pk('2', 'Second')]);
    auth.passkey.updatePasskey.mockResolvedValueOnce({ error: 'nope' });
    renderManager(auth);
    await screen.findByText('Old');
    fireEvent.click(screen.getByRole('button', { name: 'Rename Old' }));
    fireEvent.change(screen.getByDisplayValue('Old'), { target: { value: 'X' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/failed to rename passkey/i)).toBeInTheDocument();
  });

  it('cancels a pending delete', async () => {
    const auth = makeAuth([pk('1', 'One'), pk('2', 'Two')]);
    renderManager(auth);
    await screen.findByText('One');
    fireEvent.click(screen.getByRole('button', { name: 'Delete One' }));
    expect(screen.getByRole('button', { name: 'Delete passkey' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Delete passkey' })).not.toBeInTheDocument()
    );
    expect(auth.passkey.deletePasskey).not.toHaveBeenCalled();
  });

  it('surfaces a delete error', async () => {
    const auth = makeAuth([pk('1', 'One'), pk('2', 'Two')]);
    auth.passkey.deletePasskey.mockResolvedValueOnce({ error: 'nope' });
    renderManager(auth);
    await screen.findByText('One');
    fireEvent.click(screen.getByRole('button', { name: 'Delete One' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete passkey' }));
    expect(await screen.findByText(/failed to delete passkey/i)).toBeInTheDocument();
  });

  it('names every row control after its passkey', async () => {
    renderManager(makeAuth([pk('1', 'MacBook'), pk('2', 'Phone')]));
    await screen.findByText('MacBook');

    for (const name of ['Rename MacBook', 'Delete MacBook', 'Rename Phone', 'Delete Phone']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('tells two unnamed passkeys apart by the date each was added', async () => {
    renderManager(
      makeAuth([
        { id: '1', name: null, createdAt: '2026-01-05T12:00:00.000Z' },
        { id: '2', name: '', createdAt: '2026-03-09T12:00:00.000Z' },
      ])
    );
    expect(await screen.findAllByText('Unnamed passkey')).toHaveLength(2);

    const names = screen
      .getAllByRole('button', { name: /^Rename unnamed passkey added / })
      .map((b) => b.getAttribute('aria-label'));
    expect(new Set(names).size).toBe(2);
  });

  it('asks before deleting, naming the passkey', async () => {
    const auth = makeAuth([pk('1', 'One'), pk('2', 'Two')]);
    renderManager(auth);
    await screen.findByText('One');

    fireEvent.click(screen.getByRole('button', { name: 'Delete One' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Delete One?')).toBeInTheDocument();
    expect(
      within(dialog).getByText('You can no longer sign in with it. This cannot be undone.')
    ).toBeInTheDocument();
    expect(auth.passkey.deletePasskey).not.toHaveBeenCalled();
  });

  it('announces loading, then the empty state, in a status region', async () => {
    renderManager(makeAuth([]));
    expect(screen.getByText('Loading passkeys...').closest('[role="status"]')).not.toBeNull();
    const empty = await screen.findByText(/no passkeys registered/i);
    expect(empty.closest('[role="status"]')).not.toBeNull();
  });

  it('keeps the list mounted while it refetches', async () => {
    const auth = makeAuth([pk('1', 'One'), pk('2', 'Two')]);
    let finishRefetch: (v: { data: PasskeyRecord[] }) => void = () => {};
    renderManager(auth);
    await screen.findByText('One');
    auth.passkey.listUserPasskeys.mockReturnValueOnce(
      new Promise((resolve) => {
        finishRefetch = resolve;
      })
    );

    fireEvent.click(screen.getByRole('button', { name: 'Add passkey' }));
    await waitFor(() => expect(auth.passkey.listUserPasskeys).toHaveBeenCalledTimes(2));
    expect(screen.getByText('One')).toBeInTheDocument();
    expect(screen.queryByText('Loading passkeys...')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add passkey/ })).toHaveAttribute(
      'aria-busy',
      'true'
    );
    finishRefetch({ data: [pk('1', 'One'), pk('2', 'Two'), pk('3', 'Three')] });
    expect(await screen.findByText('Three')).toBeInTheDocument();
  });

  it('shows a load failure as an alert with a retry, not as an empty list', async () => {
    const auth = makeAuth([pk('1', 'One')]);
    auth.passkey.listUserPasskeys.mockResolvedValueOnce({ error: 'boom' });
    renderManager(auth);

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load passkeys');
    expect(screen.queryByText(/no passkeys registered/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('One')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('marks the save button busy while a rename is in flight', async () => {
    const auth = makeAuth([pk('1', 'Old'), pk('2', 'Second')]);
    auth.passkey.updatePasskey.mockReturnValueOnce(new Promise(() => {}));
    renderManager(auth);
    await screen.findByText('Old');
    fireEvent.click(screen.getByRole('button', { name: 'Rename Old' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^Save/ })).toHaveAttribute('aria-busy', 'true')
    );
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });

  it('marks the delete button busy while a delete is in flight', async () => {
    const auth = makeAuth([pk('1', 'One'), pk('2', 'Two')]);
    auth.passkey.deletePasskey.mockReturnValueOnce(new Promise(() => {}));
    renderManager(auth);
    await screen.findByText('One');
    fireEvent.click(screen.getByRole('button', { name: 'Delete One' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete passkey' }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Delete One' })).toHaveAttribute(
        'aria-busy',
        'true'
      )
    );
  });
});

describe('PasskeyManager focus', () => {
  it('moves into the name field when a rename starts', async () => {
    renderManager(makeAuth([pk('1', 'Old'), pk('2', 'Second')]));
    await screen.findByText('Old');
    fireEvent.click(screen.getByRole('button', { name: 'Rename Old' }));
    await waitFor(() => expect(screen.getByLabelText('New name for Old')).toHaveFocus());
  });

  it('returns to the rename button when a rename is cancelled', async () => {
    renderManager(makeAuth([pk('1', 'Old'), pk('2', 'Second')]));
    await screen.findByText('Old');
    fireEvent.click(screen.getByRole('button', { name: 'Rename Old' }));
    fireEvent.keyDown(screen.getByLabelText('New name for Old'), { key: 'Escape' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Rename Old' })).toHaveFocus());
  });

  it('lands on the renamed row and announces the new name', async () => {
    const auth = makeAuth([pk('1', 'Old'), pk('2', 'Second')]);
    renderManager(auth);
    await screen.findByText('Old');
    auth.passkey.listUserPasskeys.mockResolvedValue({ data: [pk('1', 'New'), pk('2', 'Second')] });

    fireEvent.click(screen.getByRole('button', { name: 'Rename Old' }));
    fireEvent.change(screen.getByLabelText('New name for Old'), { target: { value: 'New' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Rename New' })).toHaveFocus());
    expect(screen.getByText('Passkey renamed to New.')).toBeInTheDocument();
  });

  it('returns to the name field when a rename fails', async () => {
    const auth = makeAuth([pk('1', 'Old'), pk('2', 'Second')]);
    auth.passkey.updatePasskey.mockRejectedValueOnce(new Error('down'));
    renderManager(auth);
    await screen.findByText('Old');
    fireEvent.click(screen.getByRole('button', { name: 'Rename Old' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(/failed to rename passkey/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('New name for Old')).toHaveFocus());
  });

  it('lands on "Add passkey" after a delete and announces it', async () => {
    const auth = makeAuth([pk('1', 'One'), pk('2', 'Two')]);
    renderManager(auth);
    await screen.findByText('One');
    auth.passkey.listUserPasskeys.mockResolvedValue({ data: [pk('2', 'Two')] });

    fireEvent.click(screen.getByRole('button', { name: 'Delete One' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete passkey' }));

    await waitFor(() => expect(screen.queryByText('One')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add passkey' })).toHaveFocus());
    expect(screen.getByText('Passkey One deleted.')).toBeInTheDocument();
  });

  it('returns to the delete button when a delete throws', async () => {
    const auth = makeAuth([pk('1', 'One'), pk('2', 'Two')]);
    auth.passkey.deletePasskey.mockRejectedValueOnce(new Error('down'));
    renderManager(auth);
    await screen.findByText('One');
    fireEvent.click(screen.getByRole('button', { name: 'Delete One' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete passkey' }));

    expect(await screen.findByText(/failed to delete passkey/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete One' })).toHaveFocus());
  });

  it('lands on "Add passkey" after an add and announces it', async () => {
    const auth = makeAuth([]);
    renderManager(auth);
    await screen.findByText(/no passkeys registered/i);
    auth.passkey.listUserPasskeys.mockResolvedValue({ data: [pk('1', 'Phone')] });
    fireEvent.click(screen.getByRole('button', { name: 'Add passkey' }));

    expect(await screen.findByText('Phone')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add passkey' })).toHaveFocus());
    expect(screen.getByText('Passkey added.')).toBeInTheDocument();
  });
});

// Classes are read back from a render because they are written inline in JSX.
// Each element is asserted present first, so a missed selector cannot pass.
describe('PasskeyManager design-language classes', () => {
  it('stacks a row below sm and never truncates the name', async () => {
    renderManager(makeAuth([pk('1', 'MacBook Pro'), pk('2', 'Phone')]));
    const name = await screen.findByText('MacBook Pro');
    const row = name.closest('li');
    expect(row).not.toBeNull();
    expect(row?.className).toContain('flex-col!');
    expect(row?.className).toContain('sm:flex-row!');
    expect(name.className).toContain('break-words');
    expect(name.className).not.toContain('truncate');
  });

  it('sets the added date in tabular figures, as a <time>', async () => {
    renderManager(makeAuth([pk('1', 'MacBook Pro')]));
    await screen.findByText('MacBook Pro');
    const time = document.querySelector('time');
    expect(time).not.toBeNull();
    expect(time?.getAttribute('datetime')).toBe('2026-01-01T00:00:00.000Z');
    expect(time?.closest('.tabular-nums')).not.toBeNull();
  });

  it('gives every row control the 44px floor and the shared focus ring', async () => {
    renderManager(makeAuth([pk('1', 'One'), pk('2', 'Two')]));
    await screen.findByText('One');
    fireEvent.click(screen.getByRole('button', { name: 'Rename Two' }));
    const controls = [
      screen.getByRole('button', { name: 'Rename One' }),
      screen.getByRole('button', { name: 'Delete One' }),
      screen.getByRole('button', { name: 'Save' }),
      screen.getByRole('button', { name: 'Cancel' }),
    ];
    for (const control of controls) {
      expect(control.className).toContain('min-h-11');
      expect(control.className).toContain('focus-visible:ring-primary-8');
    }
  });

  it('leaves the rename field on the library size: 16px text, 44px tall', async () => {
    renderManager(makeAuth([pk('1', 'Old'), pk('2', 'Second')]));
    await screen.findByText('Old');
    fireEvent.click(screen.getByRole('button', { name: 'Rename Old' }));
    const input = screen.getByLabelText('New name for Old');
    expect(input.className).toContain('text-base');
    expect(input.className).toContain('min-h-11');
    expect(input.className).not.toMatch(/\bh-8\b|\btext-sm\b/);
  });

  it('paints from role scales only: no legacy colour alias, no step-10 text', async () => {
    const { container } = renderManager(makeAuth([pk('1', 'One'), pk('2', 'Two')]));
    await screen.findByText('One');
    fireEvent.click(screen.getByRole('button', { name: 'Rename Two' }));
    const classes = [...container.querySelectorAll('[class]')]
      .map((el) => el.getAttribute('class') ?? '')
      .join(' ');
    expect(classes).toContain('text-destructive-11');
    expect(classes).not.toMatch(/\b(green|red)-\d+\b/);
    // The lookbehind skips a variant: the library's `placeholder:text-neutral-9`.
    expect(classes).not.toMatch(/(?<!:)\btext-neutral-(9|10)\b/);
  });
});
