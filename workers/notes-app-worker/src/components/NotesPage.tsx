/**
 * The signed-in view: a list of the user's notes, a form to add one, and an editor for the
 * selected note. Server state lives in React Query under `notesQueryKey`; every mutation
 * refetches the list rather than patching the cache, so the list order is always the server's.
 */

import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, ConfirmButton, EmptyState, Input, QueryBody, Textarea } from '@workers/react-ui';
import type { Note } from '@workers/shared/notes';
import { createNote, deleteNote, listNotes, notesQueryKey, updateNote } from '../lib/notes-api';

function NewNoteForm() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const create = useMutation({
    mutationFn: createNote,
    onSuccess: () => {
      setTitle('');
      return queryClient.invalidateQueries({ queryKey: notesQueryKey });
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (title.trim() !== '') create.mutate({ title: title.trim(), body: '' });
  };

  return (
    <form onSubmit={submit} className="flex gap-2">
      <Input
        aria-label="New note title"
        placeholder="New note title"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        maxLength={200}
        className="flex-1"
      />
      <Button type="submit" disabled={title.trim() === ''} loading={create.isPending}>
        Add note
      </Button>
    </form>
  );
}

function NoteEditor({ note, onDeleted }: { note: Note; onDeleted: () => void }) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const refresh = () => queryClient.invalidateQueries({ queryKey: notesQueryKey });
  const save = useMutation({
    mutationFn: () => updateNote(note.id, { title: title.trim(), body }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: () => deleteNote(note.id),
    onSuccess: async () => {
      onDeleted();
      await refresh();
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (title.trim() !== '') save.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" aria-label="Edit note">
      <label className="flex flex-col gap-1 text-sm">
        Title
        <Input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Body
        <Textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          rows={8}
          autoResize
        />
      </label>
      <div className="flex gap-2">
        <Button type="submit" disabled={title.trim() === ''} loading={save.isPending}>
          Save
        </Button>
        <ConfirmButton
          title="Delete this note?"
          description="It cannot be recovered."
          confirmLabel="Delete note"
          onConfirm={() => remove.mutate()}
          loading={remove.isPending}
        >
          <Button type="button" variant="outline" color="danger">
            Delete
          </Button>
        </ConfirmButton>
      </div>
    </form>
  );
}

export function NotesPage() {
  const notes = useQuery({ queryKey: notesQueryKey, queryFn: listNotes });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = notes.data?.find((note) => note.id === selectedId) ?? null;

  return (
    <div className="flex flex-col gap-6">
      <NewNoteForm />
      <div className="grid gap-6 md:grid-cols-[16rem_1fr]">
        <QueryBody
          query={notes}
          empty={<EmptyState title="No notes yet" description="Add one above." />}
        >
          {(list) => (
            <ul aria-label="Notes" className="flex flex-col gap-1">
              {list.map((note) => (
                <li key={note.id}>
                  <Button
                    variant={note.id === selectedId ? 'solid' : 'ghost'}
                    fullWidth
                    className="justify-start"
                    aria-pressed={note.id === selectedId}
                    onClick={() => setSelectedId(note.id)}
                  >
                    {note.title}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </QueryBody>
        {selected !== null && (
          // Keyed by id and edit time, so the form resets when the selection or the note changes.
          <NoteEditor
            key={`${selected.id}:${selected.updatedAt}`}
            note={selected}
            onDeleted={() => setSelectedId(null)}
          />
        )}
      </div>
    </div>
  );
}
