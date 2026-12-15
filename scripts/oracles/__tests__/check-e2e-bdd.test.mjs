import { afterAll, describe, expect, it } from 'vitest';
import { fixtureTrees, run, stage, track, write } from './oracle-fixture.mjs';

/**
 * `check-e2e-bdd.mjs` asks git for the files under its own location, so each case stages it into
 * a fresh repository holding one worker's suite.
 */
const trees = fixtureTrees('e2e-bdd');
afterAll(trees.cleanup);

const W = 'workers/site-worker';

const CONFIG = `import { defineSuiteConfig } from '@workers/spa-e2e';
export default defineSuiteConfig({
  dir: import.meta.dirname,
  baseURL: 'http://localhost:1',
  projects: [{ name: 'desktop' }],
});
`;

const FIXTURES = `import { test as base } from '@workers/spa-e2e';
import { SitePage } from './site.page';
export const test = base.extend<{ site: SitePage }>({
  site: async ({ page }, use) => use(new SitePage(page)),
});
`;

const PAGE = `import type { Page } from '@playwright/test';
import { expect } from '@workers/spa-e2e';
import { Fixture, Given, Then, When } from 'playwright-bdd/decorators';
import type { test } from './fixtures';

export
@Fixture<typeof test>('site')
class SitePage {
  constructor(private readonly page: Page) {}

  @Given('the API is mocked')
  async mocked() {}

  @When('a reader opens {string}')
  async open(path: string) {
    await this.page.goto(path);
  }

  @Then(/^the "(.+)" heading is shown$/)
  async heading(name: string) {
    await expect(this.page.getByRole('heading', { name })).toBeVisible();
  }
}
`;

const FEATURE = `Feature: The site
  The pages a reader reaches, served by the real asset server.

  Background:
    Given the API is mocked

  @responsive
  Scenario Outline: The <path> page has its heading
    When a reader opens "<path>"
    Then the "<heading>" heading is shown

    @narrow
    Examples:
      | path     | heading |
      | /        | Home    |
      | notes.md | Notes   |

  Scenario: A missing page is a 404 at /w/abc/t/1, wider than 768
    When a reader opens "/w/abc/t/1"
    Then the "Page not found" heading is shown
`;

const CLEAN = {
  [`${W}/playwright.config.ts`]: CONFIG,
  [`${W}/e2e/features/site.feature`]: FEATURE,
  [`${W}/e2e/steps/fixtures.ts`]: FIXTURES,
  [`${W}/e2e/steps/site.page.ts`]: PAGE,
  [`${W}/e2e/fixtures.mjs`]:
    'export async function installMocks(page) { await page.route("**", (r) => r.continue()); }\n',
  [`${W}/e2e/auth.setup.ts`]:
    "import { test as setup } from '@playwright/test';\nsetup('signs in', async () => {});\n",
};

function oracle(changes = {}) {
  const root = trees.tree();
  const script = stage(root, 'scripts/oracles/check-e2e-bdd.mjs');
  for (const [rel, text] of Object.entries({ ...CLEAN, ...changes })) {
    if (text !== null) write(root, rel, text);
  }
  track(root);
  const json = run(process.execPath, [script, '--json'], { cwd: root });
  const human = run(process.execPath, [script], { cwd: root });
  const report = json.stdout ? JSON.parse(json.stdout) : { problems: [] };
  return { code: json.code, problems: report.problems, report, human };
}

const rules = (r) => r.problems.map((p) => p.rule);
const feature = (text) => ({ [`${W}/e2e/features/site.feature`]: text });
const page = (change) => ({ [`${W}/e2e/steps/site.page.ts`]: change(PAGE) });

describe('check-e2e-bdd.mjs', () => {
  it('accepts a Gherkin suite: an outline with tagged examples, a setup project, file names and paths', () => {
    const r = oracle();
    expect(r.problems).toEqual([]);
    expect(r.code).toBe(0);
    expect(r.report).toMatchObject({ workers: 1, features: 1 });
    expect(r.human.out).toMatch(/✓ e2e-bdd:check — 1 suites, 1 features, 3 steps/);
  });

  it('E0: refuses a tree with no suite at all, and a suite with no feature', () => {
    const none = oracle({ [`${W}/playwright.config.ts`]: null });
    expect(none.code).toBe(2);
    expect(none.human.out).toContain('E0');
    const empty = oracle({ [`${W}/e2e/features/site.feature`]: null });
    expect(rules(empty)).toContain('E0');
  });

  it('E1: refuses a hand-written spec, and a test declared from any e2e file', () => {
    const spec = oracle({ [`${W}/e2e/site.spec.ts`]: 'export {};\n' });
    expect(spec.problems).toEqual([
      expect.objectContaining({ rule: 'E1', where: `${W}/e2e/site.spec.ts` }),
    ]);
    const inline = oracle({
      [`${W}/e2e/helpers.ts`]:
        "import { test as t } from '@workers/spa-e2e';\nt.describe.configure({ retries: 0 });\nt('x', async () => {});\nexport const info = () => t.info();\n",
    });
    expect(inline.problems.map((p) => p.where)).toEqual([
      `${W}/e2e/helpers.ts:2`,
      `${W}/e2e/helpers.ts:3`,
    ]);
  });

  it('E2: refuses a config built by hand, a test directory of its own, and features outside e2e/', () => {
    const r = oracle({
      [`${W}/playwright.config.ts`]:
        "import { defineConfig } from '@playwright/test';\nexport default defineConfig({ testDir: './e2e', testMatch: '**/*.spec.ts', features: 'features/*.feature' });\n",
    });
    expect(rules(r)).toEqual(['E2', 'E2', 'E2', 'E2', 'E2']);
    expect(r.human.out).toContain('does not call `defineSuiteConfig`');
    const setup = oracle({
      [`${W}/playwright.config.ts`]: CONFIG.replace(
        "[{ name: 'desktop' }]",
        "[{ name: 'setup', testDir: './e2e', testMatch: /auth\\.setup\\.ts/ }]"
      ),
    });
    expect(setup.problems).toEqual([]);
    const noDir = oracle({
      [`${W}/playwright.config.ts`]: CONFIG.replace('  dir: import.meta.dirname,\n', ''),
    });
    expect(noDir.problems).toEqual([
      expect.objectContaining({ rule: 'E2', what: 'passes no `dir: import.meta.dirname`' }),
    ]);
  });

  it('E3: refuses createBdd, a pattern that is not a literal, and steps on a class with no @Fixture', () => {
    const r = oracle({
      ...page((text) =>
        text
          .replace("@Given('the API is mocked')", '@Given(MOCKED)')
          .replace("@Fixture<typeof test>('site')\n", '')
      ),
      [`${W}/e2e/steps/more.ts`]:
        "import { createBdd } from 'playwright-bdd';\nexport const { Given } = createBdd();\n",
    });
    expect(rules(r).filter((rule) => rule === 'E3')).toHaveLength(3);
    expect(r.human.out).toContain('takes a pattern that is not a literal');
    expect(r.human.out).toContain('SitePage has steps and no @Fixture');
    const base = oracle({
      ...page((text) => text.replace("@Fixture<typeof test>('site')\n", '')),
      [`${W}/e2e/steps/child.page.ts`]:
        "import { Fixture } from 'playwright-bdd/decorators';\nimport { SitePage } from './site.page';\n@Fixture('child')\nexport class ChildPage extends SitePage {}\n",
    });
    expect(base.problems).toEqual([]);
  });

  it('E4 and E5: refuses a step nothing defines, one two steps match, and a step nothing uses', () => {
    const r = oracle({
      ...feature(FEATURE.replace('Given the API is mocked', 'Given the API is down')),
      [`${W}/e2e/steps/other.page.ts`]: PAGE.replace("'site'", "'other'").replace(
        'class SitePage',
        'class OtherPage'
      ),
    });
    const where = (rule) => r.problems.filter((p) => p.rule === rule).map((p) => p.what);
    expect(where('E4')).toContainEqual('"the API is down" matches no step');
    expect(where('E4')).toContainEqual(
      expect.stringMatching(/^"a reader opens "\/"" matches 2 steps/)
    );
    expect(where('E5')).toEqual([
      "@Given('the API is mocked') is used by no feature",
      "@Given('the API is mocked') is used by no feature",
    ]);
  });

  it('E6: refuses a nameless or undescribed feature, a scenario with no Then, a repeat name and a bad outline', () => {
    const r = oracle(
      feature(`Feature:

  Background:
    Given the API is mocked
    When a reader opens "/"

  Scenario: Twice
    When a reader opens "/"
    Then the "Home" heading is shown

  Scenario: Twice
    When a reader opens "/"

  Scenario Outline: Unused <path>
    When a reader opens "<path>"
    Then the "Home" heading is shown

    Examples:
      | path | extra |
`)
    );
    const what = r.problems.filter((p) => p.rule === 'E6').map((p) => p.what);
    expect(what).toEqual([
      'the Feature has no name',
      'the Feature has no description',
      'a Background holds more than Given',
      'scenario name "Twice" repeats',
      'a scenario has no Then',
      'an outline has no Examples rows',
      'column <extra> is unused',
    ]);
    expect(rules(oracle(feature('Feature: x\n  Scenario: y\n    Given\n  Oops')))).toContain('E6');
  });

  it('E7: refuses an unknown tag and a tag that leaves a scenario out of CI', () => {
    const r = oracle(
      feature(FEATURE.replace('@responsive', '@responsive @smoke').replace('@narrow', '@only'))
    );
    expect(r.problems.filter((p) => p.rule === 'E7').map((p) => p.what)).toEqual([
      '`@smoke` is not a known tag',
      '`@only` leaves a scenario out of CI',
    ]);
    expect(
      rules(oracle(feature(FEATURE.replace('@narrow', '@timeout:5000 @mode:serial @fixture:site'))))
    ).toEqual([]);
  });

  it.each([
    ['an id selector', '#submit'],
    ['a class selector', '.btn-primary'],
    ['an attribute selector', 'a[href^="/posts/"]'],
    ['a pseudo-class', 'li:nth-child(2)'],
    ['a Playwright selector engine', 'text=Save'],
    ['an XPath', '//main/h1'],
    ['a locator', 'data-testid=save'],
    ['a child combinator', 'body > header'],
  ])('E8: refuses %s in Gherkin text', (what, selector) => {
    const r = oracle(feature(FEATURE.replace('| notes.md | Notes   |', `| ${selector} | Notes |`)));
    expect(r.problems).toContainEqual(
      expect.objectContaining({ rule: 'E8', what: expect.stringContaining(what) })
    );
  });
});
