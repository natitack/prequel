/** The suite's `test`: the kit's, with the notes page object as a fixture. */
import { test as base } from '@workers/spa-e2e';
import { NotesPage } from './notes.page';

export const test = base.extend<{ notes: NotesPage }>({
  notes: async ({ page }, provide) => provide(new NotesPage(page)),
});
