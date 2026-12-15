// What shots.mjs and audit.mjs both walk; Node strips its types to load it, so they are erasable.

import { readdirSync } from 'node:fs';
import path from 'node:path';

export interface StagePage {
  waitForSelector(selector: string, options: { timeout: number }): Promise<unknown>;
  locator(selector: string): {
    count(): Promise<number>;
    textContent(): Promise<string | null>;
  };
  waitForTimeout(ms: number): Promise<void>;
}

/** Every subject under `root`, screens then previews; a leading `_` hides one, as the nav does. */
export function labSubjects(root: string): string[] {
  const subjectsIn = (dir: string) =>
    readdirSync(path.join(root, dir))
      .filter((file) => file.endsWith('.tsx') && !file.startsWith('_'))
      .map((file) => file.replace(/\.tsx$/, ''))
      .sort((a, b) => a.localeCompare(b));
  return [...subjectsIn('screens'), ...subjectsIn('previews')];
}

/** Waits for the stage; `data-lab-ready` marks the error panel too, so a failed stage throws. */
export async function settleStage(page: StagePage, label: string): Promise<void> {
  await page.waitForSelector('[data-lab-ready]', { timeout: 20000 });
  if (await page.locator('[data-lab-error]').count()) {
    const why = await page.locator('[data-lab-error] p').textContent();
    throw new Error(`stage reported an error for ${label}: ${why}`);
  }
  await page.waitForTimeout(150);
}
