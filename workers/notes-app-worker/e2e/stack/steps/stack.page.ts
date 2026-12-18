/**
 * The notes app as its owner drives it on the running stack. Sign-in is the real magic link: local
 * wrangler writes each email to a file and logs its path, so no secret is read. The note's title is
 * unique and only that note is deleted, so a developer's own notes are left alone.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { APIResponse, Page } from '@playwright/test';
import { expect } from '@workers/spa-e2e';
import { Fixture, Given, Then, When } from 'playwright-bdd/decorators';
import type { test } from './fixtures';

const GATEWAY_LOG = path.resolve(import.meta.dirname, '../../../../../.dev-logs/api-gateway.log');
const OWNER = process.env.PREQUEL_OWNER_EMAIL || 'owner@example.com';

const gatewayLog = () => (existsSync(GATEWAY_LOG) ? readFileSync(GATEWAY_LOG, 'utf8') : '');

/** The link in the newest email logged after `offset`, or null until one is. */
function signInLink(offset: number): string | null {
  const file = [
    ...gatewayLog()
      .slice(offset)
      .matchAll(/^Text: (.+)$/gm),
  ].at(-1)?.[1];
  if (file === undefined || !existsSync(file)) return null;
  return /https?:\/\/\S+/.exec(readFileSync(file, 'utf8'))?.[0] ?? null;
}

export
@Fixture<typeof test>('stack')
class StackPage {
  private readonly title = `E2E ${randomUUID()}`;
  private logOffset = 0;
  private answer: APIResponse | undefined;

  constructor(private readonly page: Page) {}

  @Given('the owner has asked for a sign-in link')
  async askForLink() {
    this.logOffset = gatewayLog().length;
    await this.page.goto('/');
    await this.page.getByRole('textbox', { name: 'Email' }).fill(OWNER);
    await this.page.getByRole('button', { name: 'Email me a sign-in link' }).click();
    await expect(this.page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  }

  @When('the owner opens the link from the email')
  async openLink() {
    await expect
      .poll(() => signInLink(this.logOffset), { message: `no sign-in email in ${GATEWAY_LOG}` })
      .not.toBeNull();
    await this.page.goto(signInLink(this.logOffset) ?? '');
  }

  @When('the owner adds a note of their own')
  async addNote() {
    await this.page.getByRole('textbox', { name: 'New note title' }).fill(this.title);
    await this.page.getByRole('button', { name: 'Add note' }).click();
  }

  @When('the owner writes {string} in the note')
  async writeBody(body: string) {
    await this.note().click();
    await this.page.getByRole('textbox', { name: 'Body' }).fill(body);
    const saved = this.page.waitForResponse((r) => r.request().method() === 'PATCH');
    await this.page.getByRole('button', { name: 'Save' }).click();
    expect((await saved).status()).toBe(200);
  }

  @When('the owner reloads the page')
  async reload() {
    await this.page.reload();
    await expect(this.page.getByRole('textbox', { name: 'New note title' })).toBeVisible();
  }

  @When('the owner deletes the note')
  async deleteNote() {
    await this.page.getByRole('button', { name: 'Delete' }).click();
    const deleted = this.page.waitForResponse((r) => r.request().method() === 'DELETE');
    await this.page.getByRole('button', { name: 'Delete note' }).click();
    expect((await deleted).status()).toBe(204);
  }

  @Then('the note still says {string}')
  async says(body: string) {
    await this.note().click();
    await expect(this.page.getByRole('textbox', { name: 'Body' })).toHaveValue(body);
  }

  @Then('the note is gone')
  async gone() {
    // The list or its empty state, so an absent note is not a list that has yet to load.
    const loaded = this.page
      .getByRole('list', { name: 'Notes' })
      .or(this.page.getByText('No notes yet'));
    await expect(loaded).toBeVisible();
    await expect(this.note()).toHaveCount(0);
  }

  @When('a signed-out visitor asks for the notes')
  async askForNotes() {
    this.answer = await this.page.request.get('/api/notes');
  }

  @Then('the request is refused as unauthorized')
  refused() {
    expect(this.answer?.status()).toBe(401);
  }

  private note() {
    return this.page.getByRole('button', { name: this.title });
  }
}
