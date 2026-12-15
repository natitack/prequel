/** The notes product's wire contract, shared by notes-worker, the gateway and the SPA. */

import { z } from 'zod';

export const NOTE_TITLE_MAX = 200;
export const NOTE_BODY_MAX = 20_000;

export const noteSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  body: z.string(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Note = z.infer<typeof noteSchema>;

export const noteCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(NOTE_TITLE_MAX),
    body: z.string().max(NOTE_BODY_MAX).default(''),
  })
  .strict();
export type NoteCreate = z.input<typeof noteCreateSchema>;

/** At least one field: an empty patch is a client bug, not a no-op. */
export const notePatchSchema = z
  .object({
    title: z.string().trim().min(1).max(NOTE_TITLE_MAX).optional(),
    body: z.string().max(NOTE_BODY_MAX).optional(),
  })
  .strict()
  .refine((patch) => patch.title !== undefined || patch.body !== undefined, {
    message: 'a patch names at least one of title and body',
  });
export type NotePatch = z.input<typeof notePatchSchema>;

export const noteResponseSchema = z.object({ note: noteSchema });
export const noteListResponseSchema = z.object({ notes: z.array(noteSchema) });
