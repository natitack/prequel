/** The suite's `test`: the kit's, with the journey's page object as a fixture. */
import { test as base } from '@workers/spa-e2e';
import { StackPage } from './stack.page';

export const test = base.extend<{ stack: StackPage }>({
  stack: async ({ page }, provide) => provide(new StackPage(page)),
});
