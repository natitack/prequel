/** The notes API as the SPA sees it: `/api/notes`, validated with the schemas the worker uses. */

import { requestEmpty, requestJson } from '@workers/client-runtime/api';
import {
  noteListResponseSchema,
  noteResponseSchema,
  type Note,
  type NoteCreate,
  type NotePatch,
} from '@workers/shared/notes';

const BASE = '/api/notes';

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const notesQueryKey = ['notes'] as const;

export async function listNotes(): Promise<Note[]> {
  return (await requestJson(BASE, noteListResponseSchema)).notes;
}

export async function createNote(input: NoteCreate): Promise<Note> {
  return (await requestJson(BASE, noteResponseSchema, jsonInit('POST', input))).note;
}

export async function updateNote(id: string, patch: NotePatch): Promise<Note> {
  const url = `${BASE}/${encodeURIComponent(id)}`;
  return (await requestJson(url, noteResponseSchema, jsonInit('PATCH', patch))).note;
}

export async function deleteNote(id: string): Promise<void> {
  await requestEmpty(`${BASE}/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
