/** The notes store. Every statement is scoped by `user_id`, so one user never sees another's. */

import type { Note } from '@workers/shared/notes';

interface NoteRow {
  id: string;
  title: string;
  body: string;
  created_at: string;
  updated_at: string;
}

const COLUMNS = 'id, title, body, created_at, updated_at';

const toNote = (row: NoteRow): Note => ({
  id: row.id,
  title: row.title,
  body: row.body,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export async function listNotes(db: D1Database, userId: string): Promise<Note[]> {
  const { results } = await db
    .prepare(
      `SELECT ${COLUMNS} FROM notes WHERE user_id = ? ORDER BY updated_at DESC, created_at DESC, id`
    )
    .bind(userId)
    .all<NoteRow>();
  return results.map(toNote);
}

export async function readNote(db: D1Database, userId: string, id: string): Promise<Note | null> {
  const row = await db
    .prepare(`SELECT ${COLUMNS} FROM notes WHERE user_id = ? AND id = ?`)
    .bind(userId, id)
    .first<NoteRow>();
  return row === null ? null : toNote(row);
}

export async function createNote(
  db: D1Database,
  userId: string,
  input: { title: string; body: string },
  now = new Date()
): Promise<Note> {
  const at = now.toISOString();
  const row = await db
    .prepare(
      `INSERT INTO notes (id, user_id, title, body, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?) RETURNING ${COLUMNS}`
    )
    .bind(crypto.randomUUID(), userId, input.title, input.body, at, at)
    .first<NoteRow>();
  return toNote(row!);
}

/** The patched note, or `null` when the user has no note with that id. */
export async function patchNote(
  db: D1Database,
  userId: string,
  id: string,
  patch: { title?: string; body?: string },
  now = new Date()
): Promise<Note | null> {
  const row = await db
    .prepare(
      `UPDATE notes SET title = coalesce(?, title), body = coalesce(?, body), updated_at = ?
       WHERE user_id = ? AND id = ? RETURNING ${COLUMNS}`
    )
    .bind(patch.title ?? null, patch.body ?? null, now.toISOString(), userId, id)
    .first<NoteRow>();
  return row === null ? null : toNote(row);
}

/** Whether a note was deleted: `false` when the user has no note with that id. */
export async function deleteNote(db: D1Database, userId: string, id: string): Promise<boolean> {
  const result = await db
    .prepare('DELETE FROM notes WHERE user_id = ? AND id = ?')
    .bind(userId, id)
    .run();
  return result.meta.changes > 0;
}
