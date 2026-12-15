import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { labSubjects, settleStage, type StagePage } from '../src/lab-subjects.ts';

describe('labSubjects', () => {
  let root = '';
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('lists the screens then the previews, sorted, leaving out `_` modules and other files', () => {
    root = mkdtempSync(path.join(tmpdir(), 'lab-subjects-'));
    const files = {
      screens: ['Weekly.tsx', 'Inbox.tsx', '_Draft.tsx', 'notes.md'],
      previews: ['Menu.tsx', 'Button.tsx', '_shared.tsx', 'Badge.ts'],
    };
    for (const [dir, names] of Object.entries(files)) {
      // A screen's own components sit in a folder beside it, which is never a subject.
      mkdirSync(path.join(root, dir, 'parts'), { recursive: true });
      for (const name of names) writeFileSync(path.join(root, dir, name), '');
    }
    expect(labSubjects(root)).toEqual(['Inbox', 'Weekly', 'Button', 'Menu']);
  });
});

describe('settleStage', () => {
  /** A page whose stage settled, on its error panel when `error` is given. */
  const stage = (error?: string) => {
    const count = vi.fn(() => Promise.resolve(error === undefined ? 0 : 1));
    const textContent = vi.fn(() => Promise.resolve(error ?? null));
    const page = {
      waitForSelector: vi.fn(() => Promise.resolve(null)),
      locator: vi.fn(() => ({ count, textContent })),
      waitForTimeout: vi.fn(() => Promise.resolve()),
    } satisfies StagePage;
    return page;
  };

  it('waits for the stage, then lets it paint', async () => {
    const page = stage();
    await settleStage(page, 'Button-light');
    expect(page.waitForSelector).toHaveBeenCalledWith('[data-lab-ready]', { timeout: 20000 });
    expect(page.locator).toHaveBeenCalledWith('[data-lab-error]');
    expect(page.waitForTimeout).toHaveBeenCalledWith(150);
  });

  it('throws when the stage settled on its error panel, naming the subject and the reason', async () => {
    const page = stage('No preview named Buton');
    await expect(settleStage(page, 'Buton-light')).rejects.toThrow(
      'stage reported an error for Buton-light: No preview named Buton'
    );
    expect(page.locator).toHaveBeenCalledWith('[data-lab-error] p');
    expect(page.waitForTimeout).not.toHaveBeenCalled();
  });
});
