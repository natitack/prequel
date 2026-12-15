import { describe, expect, it } from 'vitest';
import { NOTE_BODY_MAX, NOTE_TITLE_MAX, noteCreateSchema, notePatchSchema } from '../notes.js';

describe('noteCreateSchema', () => {
  it('trims the title and defaults the body to empty', () => {
    expect(noteCreateSchema.parse({ title: '  Groceries ' })).toEqual({
      title: 'Groceries',
      body: '',
    });
  });

  it('refuses a blank title, an oversized field and an unknown key', () => {
    expect(noteCreateSchema.safeParse({ title: '   ' }).success).toBe(false);
    expect(noteCreateSchema.safeParse({ title: 'x'.repeat(NOTE_TITLE_MAX + 1) }).success).toBe(
      false
    );
    expect(
      noteCreateSchema.safeParse({ title: 'ok', body: 'x'.repeat(NOTE_BODY_MAX + 1) }).success
    ).toBe(false);
    expect(noteCreateSchema.safeParse({ title: 'ok', userId: 'someone-else' }).success).toBe(false);
  });
});

describe('notePatchSchema', () => {
  it('accepts either field alone', () => {
    expect(notePatchSchema.parse({ body: 'new body' })).toEqual({ body: 'new body' });
    expect(notePatchSchema.parse({ title: ' New ' })).toEqual({ title: 'New' });
  });

  it('refuses an empty patch', () => {
    expect(notePatchSchema.safeParse({}).success).toBe(false);
  });
});
