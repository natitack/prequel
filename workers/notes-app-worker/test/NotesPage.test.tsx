import type { ReactNode } from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Note } from '@workers/shared/notes';
import { NotesPage } from '../src/components/NotesPage';
import { mockFetch } from './setup-react';

/** An in-memory notes-worker behind `/api/notes`, recording every call it answers. */
function fakeNotesApi(initial: Note[] = []) {
  let notes = [...initial];
  let clock = Date.parse('2026-01-01T00:00:00.000Z');
  const calls: { method: string; path: string; body: unknown }[] = [];
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  mockFetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://notes.localhost');
    const method = (init?.method ?? 'GET').toUpperCase();
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path: url.pathname, body });
    const id = url.pathname.split('/')[3];
    const now = () => new Date((clock += 1000)).toISOString();

    if (url.pathname === '/api/notes' && method === 'GET') return json({ notes });
    if (url.pathname === '/api/notes' && method === 'POST') {
      const at = now();
      const note = {
        id: `n${notes.length + 1}`,
        title: body.title,
        body: body.body ?? '',
        createdAt: at,
        updatedAt: at,
      };
      notes = [note, ...notes];
      return json({ note }, 201);
    }
    const existing = notes.find((n) => n.id === id);
    if (!existing) return json({ error: 'not_found' }, 404);
    if (method === 'PATCH') {
      const note = { ...existing, ...body, updatedAt: now() };
      notes = [note, ...notes.filter((n) => n.id !== id)];
      return json({ note });
    }
    if (method === 'DELETE') {
      notes = notes.filter((n) => n.id !== id);
      return new Response(null, { status: 204 });
    }
    return json({ error: 'unexpected' }, 500);
  });
  return { calls };
}

const NOTE: Note = {
  id: 'n1',
  title: 'Groceries',
  body: 'eggs',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return render(<NotesPage />, { wrapper: Wrapper });
}

describe('NotesPage', () => {
  beforeEach(() => mockFetch.mockReset());

  it('shows an empty state when there are no notes', async () => {
    fakeNotesApi();
    renderPage();
    expect(await screen.findByText('No notes yet')).toBeInTheDocument();
  });

  it("lists the user's notes", async () => {
    fakeNotesApi([NOTE]);
    renderPage();
    const list = await screen.findByRole('list', { name: 'Notes' });
    expect(within(list).getByRole('button', { name: /Groceries/ })).toBeInTheDocument();
  });

  it('adds a note, which then appears in the list', async () => {
    const api = fakeNotesApi();
    renderPage();
    await screen.findByText('No notes yet');

    await userEvent.type(screen.getByLabelText('New note title'), 'Ideas');
    await userEvent.click(screen.getByRole('button', { name: 'Add note' }));

    const list = await screen.findByRole('list', { name: 'Notes' });
    expect(within(list).getByRole('button', { name: /Ideas/ })).toBeInTheDocument();
    expect(api.calls).toContainEqual({
      method: 'POST',
      path: '/api/notes',
      body: { title: 'Ideas', body: '' },
    });
  });

  it('does not submit a blank title', async () => {
    const api = fakeNotesApi();
    renderPage();
    await screen.findByText('No notes yet');
    expect(screen.getByRole('button', { name: 'Add note' })).toBeDisabled();
    expect(api.calls.filter((c) => c.method === 'POST')).toEqual([]);
  });

  it('edits the selected note and saves only through PATCH', async () => {
    const api = fakeNotesApi([NOTE]);
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: /Groceries/ }));

    const body = screen.getByLabelText('Body');
    await userEvent.clear(body);
    await userEvent.type(body, 'eggs, milk');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(api.calls).toContainEqual({
        method: 'PATCH',
        path: '/api/notes/n1',
        body: { title: 'Groceries', body: 'eggs, milk' },
      })
    );
  });

  it('deletes the selected note after confirmation', async () => {
    const api = fakeNotesApi([NOTE]);
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: /Groceries/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete note' }));

    expect(await screen.findByText('No notes yet')).toBeInTheDocument();
    expect(api.calls).toContainEqual({ method: 'DELETE', path: '/api/notes/n1', body: undefined });
  });

  it('shows an error with a retry when the list cannot load', async () => {
    mockFetch.mockResolvedValue(new Response('{}', { status: 500 }));
    renderPage();
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
