/**
 * The notes app as its owner drives it. Auth is mocked at the browser boundary and `/api/notes`
 * is an in-memory store, so the suite needs no backend; every body it serves satisfies the shared
 * schemas, or the app would render its error state instead.
 */
import type { Page, Route } from '@playwright/test';
import { buildSession, expect, fulfillJson, installAuthMocks } from '@workers/spa-e2e';
import type { Note } from '@workers/shared/notes';
import { Fixture, Given, Then, When } from 'playwright-bdd/decorators';
import type { test } from './fixtures';

const NOW = '2026-01-01T00:00:00.000Z';

export
@Fixture<typeof test>('notes')
class NotesPage {
  private readonly store = new Map<string, Note>();
  private nextId = 1;

  constructor(private readonly page: Page) {}

  private add(title: string, body = ''): Note {
    const note: Note = { id: `n${this.nextId++}`, title, body, createdAt: NOW, updatedAt: NOW };
    this.store.set(note.id, note);
    return note;
  }

  private async serveNotes(): Promise<void> {
    await this.page.route('**/api/notes**', async (route: Route) => {
      const request = route.request();
      const id = /\/api\/notes\/([^/?]+)/.exec(request.url())?.[1];
      const method = request.method();
      if (!id && method === 'GET') return fulfillJson(route, { notes: [...this.store.values()] });
      if (!id && method === 'POST') {
        const { title, body } = request.postDataJSON() as { title: string; body?: string };
        return fulfillJson(route, { note: this.add(title, body) }, 201);
      }
      const note = id ? this.store.get(decodeURIComponent(id)) : undefined;
      if (!note) return fulfillJson(route, { error: 'not_found' }, 404);
      if (method === 'PATCH') {
        Object.assign(note, request.postDataJSON() as Partial<Note>, { updatedAt: NOW });
        return fulfillJson(route, { note });
      }
      if (method === 'DELETE') {
        this.store.delete(note.id);
        return route.fulfill({ status: 204 });
      }
      return fulfillJson(route, { error: 'method_not_allowed' }, 405);
    });
  }

  @Given('the visitor is signed out')
  async signedOut() {
    await installAuthMocks(this.page, { session: null });
  }

  @Given('the owner is signed in with no notes')
  async signedInEmpty() {
    await installAuthMocks(this.page, { session: buildSession({ email: 'owner@example.com' }) });
    await this.serveNotes();
  }

  @Given('the owner is signed in with a note {string}')
  async signedInWith(title: string) {
    this.add(title);
    await this.signedInEmpty();
  }

  @When('the visitor opens the app')
  async open() {
    await this.page.goto('/');
  }

  @When('the owner adds a note {string}')
  async addNote(title: string) {
    await this.page.getByRole('textbox', { name: 'New note title' }).fill(title);
    await this.page.getByRole('button', { name: 'Add note' }).click();
  }

  @When('the owner opens the note {string}')
  async openNote(title: string) {
    await this.list().getByRole('button', { name: title }).click();
  }

  @When('the owner writes {string} in its body and saves')
  async writeBody(body: string) {
    await this.page.getByRole('textbox', { name: 'Body' }).fill(body);
    await this.page.getByRole('button', { name: 'Save' }).click();
  }

  @When('the owner deletes it')
  async deleteIt() {
    await this.page.getByRole('button', { name: 'Delete' }).click();
    await this.page.getByRole('button', { name: 'Delete note' }).click();
  }

  @Then('the page asks them to sign in')
  async asksToSignIn() {
    await expect(this.page.getByRole('heading', { name: /sign in/i })).toBeVisible();
  }

  @Then('the page shows {string}')
  async shows(text: string) {
    await expect(this.page.getByText(text)).toBeVisible();
  }

  @Then('the notes list {string}')
  async lists(title: string) {
    await expect(this.list().getByRole('button', { name: title })).toBeVisible();
  }

  @Then('the note {string} was saved with the body {string}')
  async saved(title: string, body: string) {
    await expect
      .poll(() => [...this.store.values()].find((n) => n.title === title)?.body)
      .toBe(body);
  }

  private list() {
    return this.page.getByRole('list', { name: 'Notes' });
  }
}
