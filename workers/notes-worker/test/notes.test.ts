import { describe, expect, it } from 'vitest';
import { exports } from 'cloudflare:workers';
import { noteListResponseSchema, noteResponseSchema, type Note } from '@workers/shared/notes';
import { ALICE, BOB, call } from './helpers';

async function createNote(title: string, body = '', as = ALICE): Promise<Note> {
  const response = await call('/notes', { method: 'POST', body: { title, body }, as });
  expect(response.status).toBe(201);
  return noteResponseSchema.parse(await response.json()).note;
}

async function listNotes(as = ALICE): Promise<Note[]> {
  const response = await call('/notes', { as });
  expect(response.status).toBe(200);
  return noteListResponseSchema.parse(await response.json()).notes;
}

describe('the gateway boundary', () => {
  it('refuses a request the gateway did not sign', async () => {
    const response = await exports.default.fetch('http://localhost/notes');
    expect(response.status).toBe(403);
  });

  it('refuses a signed request that names no user', async () => {
    const response = await call('/notes', { as: null });
    expect(response.status).toBe(401);
  });

  it('answers /health with no user behind it, probing D1 when asked', async () => {
    const response = await exports.default.fetch('http://localhost/health?includeExternal=true');
    expect(response.status).toBe(200);
    expect(JSON.stringify(await response.json())).toMatch(/d1/i);
  });

  it('names itself at / with no user behind it', async () => {
    const response = await exports.default.fetch('http://localhost/');
    expect(await response.json()).toMatchObject({ service: 'notes-worker' });
  });
});

describe('creating and reading notes', () => {
  it('creates a note and returns it with server-set id and timestamps', async () => {
    const note = await createNote('Groceries', 'eggs, milk');
    expect(note).toMatchObject({ title: 'Groceries', body: 'eggs, milk' });
    expect(note.id).not.toBe('');
    expect(note.createdAt).toBe(note.updatedAt);
  });

  it('reads one note back by id', async () => {
    const created = await createNote('Ideas');
    const response = await call(`/notes/${created.id}`);
    expect(response.status).toBe(200);
    expect(noteResponseSchema.parse(await response.json()).note).toEqual(created);
  });

  it('lists notes most recently edited first', async () => {
    const first = await createNote('first');
    const second = await createNote('second');
    await call(`/notes/${first.id}`, { method: 'PATCH', body: { body: 'edited' } });
    expect((await listNotes()).map((n) => n.id)).toEqual([first.id, second.id]);
  });

  it('refuses an invalid note with 400 and stores nothing', async () => {
    const response = await call('/notes', { method: 'POST', body: { title: '  ' } });
    expect(response.status).toBe(400);
    expect(await listNotes()).toEqual([]);
  });
});

describe('editing and deleting', () => {
  it('patches only the fields it names and moves updatedAt forward', async () => {
    const created = await createNote('Title', 'Body');
    const response = await call(`/notes/${created.id}`, {
      method: 'PATCH',
      body: { title: 'New title' },
    });
    expect(response.status).toBe(200);
    const patched = noteResponseSchema.parse(await response.json()).note;
    expect(patched).toMatchObject({ id: created.id, title: 'New title', body: 'Body' });
    expect(patched.createdAt).toBe(created.createdAt);
    expect(patched.updatedAt >= created.updatedAt).toBe(true);
  });

  it('refuses an empty patch', async () => {
    const created = await createNote('Title');
    const response = await call(`/notes/${created.id}`, { method: 'PATCH', body: {} });
    expect(response.status).toBe(400);
  });

  it('deletes a note, after which it is gone', async () => {
    const created = await createNote('Doomed');
    expect((await call(`/notes/${created.id}`, { method: 'DELETE' })).status).toBe(204);
    expect((await call(`/notes/${created.id}`)).status).toBe(404);
    expect(await listNotes()).toEqual([]);
  });

  it('answers 404 for an id that does not exist', async () => {
    expect((await call('/notes/missing')).status).toBe(404);
    expect((await call('/notes/missing', { method: 'PATCH', body: { body: 'x' } })).status).toBe(
      404
    );
    expect((await call('/notes/missing', { method: 'DELETE' })).status).toBe(404);
  });
});

describe('isolation between users', () => {
  it("never lists, reads, edits or deletes another user's note", async () => {
    const alices = await createNote('Private', 'secret', ALICE);

    expect(await listNotes(BOB)).toEqual([]);
    expect((await call(`/notes/${alices.id}`, { as: BOB })).status).toBe(404);
    expect(
      (await call(`/notes/${alices.id}`, { method: 'PATCH', body: { body: 'pwned' }, as: BOB }))
        .status
    ).toBe(404);
    expect((await call(`/notes/${alices.id}`, { method: 'DELETE', as: BOB })).status).toBe(404);

    const response = await call(`/notes/${alices.id}`, { as: ALICE });
    expect(noteResponseSchema.parse(await response.json()).note.body).toBe('secret');
  });
});
