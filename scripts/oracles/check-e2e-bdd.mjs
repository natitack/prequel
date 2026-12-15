#!/usr/bin/env node
/**
 * Every browser suite is Gherkin: `.feature` files a person reads, run through playwright-bdd,
 * with every step a decorated method on a `@Fixture` page object, and nothing written around it.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CucumberExpression,
  ParameterTypeRegistry,
  RegularExpression,
} from '@cucumber/cucumber-expressions';
import { AstBuilder, compile, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { IdGenerator } from '@cucumber/messages';
import ts from 'typescript';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CONFIG = /^workers\/([^/]+)\/playwright(?:\.[\w-]+)?\.config\.ts$/;
const KIT = '@workers/spa-e2e';
const DECORATORS = 'playwright-bdd/decorators';
const STEP_KINDS = new Set(['Given', 'When', 'Then', 'Step']);
/** Members of `test` that declare, skip or configure a test; `extend`, `info` and `step` do not. */
const DECLARING = new Set([
  'describe',
  'only',
  'skip',
  'fixme',
  'fail',
  'slow',
  'use',
  'setTimeout',
  'beforeEach',
  'afterEach',
  'beforeAll',
  'afterAll',
]);
/** What a tag may say: a project's slice of the suite, or one of playwright-bdd's special tags. */
const TAGS = [
  /^@(?:narrow|wide|own-viewport|responsive|webkit|touch|csp-report-only|slow)$/,
  /^@(?:timeout|retries):\d+$/,
  /^@mode:(?:serial|parallel|default)$/,
  /^@fixture:[A-Za-z_$][\w$]*$/,
];
const BANNED_TAGS = new Set(['@only', '@skip', '@fixme', '@fail']);
const TAG_NAMES =
  'html|body|main|header|footer|nav|section|article|aside|div|span|ul|ol|li|a|button|input|form|' +
  'table|tr|td|th|h[1-6]|p|img|svg|dialog|label';
const SELECTORS = [
  [/(?:^|[\s"'(])#[A-Za-z_][\w-]*/, 'an id selector'],
  [/(?:^|[\s"'(])\.[A-Za-z_][\w-]*(?=[.#[:>]|\s+[>+~]\s)/, 'a compound class selector'],
  [/(?:^|[\s"'(])\.[a-z]+-[\w-]+/, 'a class selector'],
  [
    /\[(?:aria|data|role|href|src|type|name|id|class|title|for|value|placeholder|alt)[\w-]*\s*(?:[~|^$*]?=|\])/,
    'an attribute selector',
  ],
  [
    /:(?:nth-[\w-]+|has|not|is|where|has-text|text-is)\(|:(?:first|last|only)-child\b/,
    'a pseudo-class',
  ],
  [/>>|\b(?:css|xpath|text|internal:[\w-]+)=/, 'a Playwright selector engine'],
  [/(?:^|[\s"'])\/\/[A-Za-z*]/, 'an XPath'],
  [/\bdata-test(?:id)?\b|\bgetBy[A-Z]\w*|\blocator\(/, 'a locator'],
  [new RegExp(`\\b(?:${TAG_NAMES})\\s*>\\s*[a-z]`), 'a child combinator'],
];

const problems = [];
const fail = (rule, where, what, fix) => problems.push({ rule, where, what, fix });

/** Tracked files and new ones git does not ignore, so a step file is read before its commit. */
function listFiles() {
  const out = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    {
      cwd: REPO,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    }
  );
  return [...new Set(out.split('\0').filter(Boolean))].filter((file) =>
    fs.existsSync(path.join(REPO, file))
  );
}

const read = (file) => fs.readFileSync(path.join(REPO, file), 'utf8');

function parseTs(file) {
  const kind = file.endsWith('.ts') ? ts.ScriptKind.TS : ts.ScriptKind.JS;
  return ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, kind);
}

const lineOf = (sf, node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

/** Local names bound to an import's `name`, from any of `sources` (all sources when omitted). */
function importedAs(sf, name, sources) {
  const locals = new Set();
  for (const statement of sf.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const from = statement.moduleSpecifier.text;
    if (sources && !sources.includes(from)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const spec of bindings.elements) {
      if ((spec.propertyName ?? spec.name).text === name) locals.add(spec.name.text);
    }
  }
  return locals;
}

/** The identifier a call chain starts from and the member names along it, `test.describe.only`. */
function chain(expression) {
  const members = [];
  let node = expression;
  while (ts.isPropertyAccessExpression(node)) {
    members.unshift(node.name.text);
    node = node.expression;
  }
  return ts.isIdentifier(node) ? { root: node.text, members } : null;
}

// E1 — a test written by hand rather than generated from a feature.
function checkHandWritten(file, sf) {
  if (/\.(?:spec|test)\.[cm]?[jt]sx?$/.test(file)) {
    fail(
      'E1',
      file,
      'is a hand-written spec under e2e/',
      'Write it as a Scenario in e2e/features/.'
    );
    return;
  }
  if (file.endsWith('.setup.ts')) return;
  const tests = new Set(['test', ...importedAs(sf, 'test')]);
  walk(sf, (node) => {
    if (!ts.isCallExpression(node)) return;
    const called = chain(node.expression);
    if (!called || !tests.has(called.root)) return;
    if (called.members.length > 0 && !DECLARING.has(called.members[0])) return;
    const what = [called.root, ...called.members].join('.');
    fail(
      'E1',
      `${file}:${lineOf(sf, node)}`,
      `declares a test with \`${what}(…)\``,
      'A scenario is a Gherkin Scenario; a setting is a tag or the suite config.'
    );
  });
}

const stringValue = (node) =>
  ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : null;

// E2 — a suite config that does not build its test directory from Gherkin.
function checkConfig(file) {
  const sf = parseTs(file);
  const calls = importedAs(sf, 'defineSuiteConfig', [KIT]);
  let called = false;
  walk(sf, (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const name = node.expression.text;
      if (calls.has(name)) {
        called = true;
        const [options] = node.arguments;
        const dir =
          options &&
          ts.isObjectLiteralExpression(options) &&
          options.properties.find((prop) => prop.name?.getText(sf) === 'dir');
        if (!dir || !dir.getText(sf).includes('import.meta.dirname')) {
          fail(
            'E2',
            `${file}:${lineOf(sf, node)}`,
            'passes no `dir: import.meta.dirname`',
            'Pass it: a tool loading the config from elsewhere finds e2e/ through it.'
          );
        }
      }
      if (['defineConfig', 'defineBddConfig', 'defineBddProject'].includes(name)) {
        fail(
          'E2',
          `${file}:${lineOf(sf, node)}`,
          `calls \`${name}\` itself`,
          `Pass the suite's own settings to \`defineSuiteConfig\` from ${KIT}.`
        );
      }
    }
    if (!ts.isObjectLiteralExpression(node)) return;
    const props = new Map(
      node.properties
        .filter((prop) => ts.isPropertyAssignment(prop) && ts.isIdentifier(prop.name))
        .map((prop) => [prop.name.text, prop])
    );
    const setup = props.get('testMatch')?.initializer.getText(sf).includes('.setup');
    for (const key of ['testDir', 'testMatch']) {
      if (!props.has(key) || setup) continue;
      fail(
        'E2',
        `${file}:${lineOf(sf, props.get(key))}`,
        `sets \`${key}\``,
        'The generated specs are the test directory; only a setup project names its own.'
      );
    }
    for (const key of ['features', 'steps', 'outputDir']) {
      const value = props.has(key) ? stringValue(props.get(key).initializer) : undefined;
      if (value === undefined || (value !== null && value.startsWith('e2e/'))) continue;
      fail(
        'E2',
        `${file}:${lineOf(sf, props.get(key))}`,
        `points \`${key}\` outside e2e/`,
        'Keep it a literal under e2e/: every tool reads e2e/ as test-only.'
      );
    }
  });
  if (!called) {
    fail(
      'E2',
      file,
      `does not call \`defineSuiteConfig\` from ${KIT}`,
      'Build the config with it.'
    );
  }
}

function patternOf(sf, arg) {
  const text = arg && stringValue(arg);
  if (text !== null && text !== undefined) return { kind: 'expression', source: text };
  if (arg && arg.kind === ts.SyntaxKind.RegularExpressionLiteral) {
    const literal = arg.getText(sf);
    const end = literal.lastIndexOf('/');
    return { kind: 'regex', source: literal.slice(1, end), flags: literal.slice(end + 1) };
  }
  return null;
}

// E3 — a step that is not a literal pattern on a decorated page object.
function collectSteps(file, sf, registry, steps, classes) {
  const decorators = (name) => importedAs(sf, name, [DECORATORS]);
  const stepNames = new Map(
    [...STEP_KINDS].flatMap((kind) => [...decorators(kind)].map((local) => [local, kind]))
  );
  const fixtures = decorators('Fixture');
  for (const local of importedAs(sf, 'createBdd')) {
    fail('E3', file, `imports \`createBdd\` as \`${local}\``, 'Write steps as decorated methods.');
  }
  walk(sf, (node) => {
    if (!ts.isClassDeclaration(node) && !ts.isClassExpression(node)) return;
    const own = ts.getDecorators(node) ?? [];
    const isFixture = own.some((d) => {
      const called = ts.isCallExpression(d.expression) ? chain(d.expression.expression) : null;
      return called && fixtures.has(called.root);
    });
    let stepCount = 0;
    for (const member of node.members) {
      for (const decorator of ts.getDecorators(member) ?? []) {
        if (!ts.isCallExpression(decorator.expression)) continue;
        const called = chain(decorator.expression.expression);
        const kind = called && stepNames.get(called.root);
        if (!kind) continue;
        stepCount += 1;
        const where = `${file}:${lineOf(sf, decorator)}`;
        const pattern = patternOf(sf, decorator.expression.arguments[0]);
        if (!pattern) {
          fail('E3', where, `@${kind} takes a pattern that is not a literal`, 'Write it inline.');
          continue;
        }
        try {
          const matcher =
            pattern.kind === 'regex'
              ? new RegularExpression(new RegExp(pattern.source, pattern.flags), registry)
              : new CucumberExpression(pattern.source, registry);
          steps.push({ where, kind, source: pattern.source, matcher, uses: 0 });
        } catch (err) {
          fail('E3', where, `@${kind} pattern does not compile: ${err.message}`, 'Fix it.');
        }
      }
    }
    const base = node.heritageClauses
      ?.find((clause) => clause.token === ts.SyntaxKind.ExtendsKeyword)
      ?.types[0]?.expression.getText(sf);
    const name = node.name?.text ?? 'an anonymous class';
    classes.push({ name, base, isFixture, stepCount, where: `${file}:${lineOf(sf, node)}` });
  });
}

/** A class with steps is a `@Fixture` or the base of one, which runs as the subclass. */
function checkFixtures(classes) {
  const byName = new Map(classes.map((cls) => [cls.name, cls]));
  const reached = new Set();
  for (const cls of classes.filter((c) => c.isFixture)) {
    for (let at = byName.get(cls.base); at && !reached.has(at); at = byName.get(at.base)) {
      reached.add(at);
    }
  }
  for (const cls of classes) {
    if (cls.stepCount === 0 || cls.isFixture || reached.has(cls)) continue;
    fail('E3', cls.where, `${cls.name} has steps and no @Fixture`, 'Add one, or extend it in one.');
  }
}

const effectiveTypes = (stepsOf) => {
  let last = 'Unknown';
  return stepsOf.map((step) => {
    if (step.keywordType !== 'Conjunction') last = step.keywordType ?? 'Unknown';
    return last;
  });
};

const stepTexts = (step) => [
  step.text,
  ...(step.docString ? [step.docString.content] : []),
  ...(step.dataTable?.rows ?? []).flatMap((row) => row.cells.map((cell) => cell.value)),
];

function checkTags(file, tags) {
  for (const tag of tags) {
    const where = `${file}:${tag.location.line}`;
    if (BANNED_TAGS.has(tag.name)) {
      fail(
        'E7',
        where,
        `\`${tag.name}\` leaves a scenario out of CI`,
        'Fix or delete the scenario.'
      );
    } else if (!TAGS.some((allowed) => allowed.test(tag.name))) {
      fail(
        'E7',
        where,
        `\`${tag.name}\` is not a known tag`,
        'Use one docs/testing-conventions.md names.'
      );
    }
  }
}

function checkSelectors(file, line, texts) {
  for (const text of texts) {
    for (const [pattern, what] of SELECTORS) {
      const found = text.match(pattern);
      if (!found) continue;
      fail(
        'E8',
        `${file}:${line}`,
        `has ${what} (\`${found[0].trim()}\`) in Gherkin text`,
        'Say what the reader sees; the locator belongs in the page object.'
      );
      break;
    }
  }
}

function checkScenario(file, scenario, names) {
  const where = `${file}:${scenario.location.line}`;
  checkTags(file, scenario.tags);
  if (!scenario.name.trim()) fail('E6', where, 'a scenario has no name', 'Name the behaviour.');
  if (names.has(scenario.name)) {
    fail('E6', where, `scenario name "${scenario.name}" repeats`, 'Make each name distinct.');
  }
  names.add(scenario.name);
  if (scenario.steps.length === 0) fail('E6', where, 'a scenario has no steps', 'Add them.');
  else if (!effectiveTypes(scenario.steps).includes('Outcome')) {
    fail('E6', where, 'a scenario has no Then', 'State what the reader observes.');
  }
  for (const step of scenario.steps) checkSelectors(file, step.location.line, stepTexts(step));
  if (scenario.examples.length === 0) return;
  const rows = scenario.examples.reduce((sum, table) => sum + table.tableBody.length, 0);
  if (rows === 0) fail('E6', where, 'an outline has no Examples rows', 'Add a row or a Scenario.');
  const used = [scenario.name, ...scenario.steps.flatMap(stepTexts)].join('\n');
  for (const table of scenario.examples) {
    checkTags(file, table.tags);
    const cells = [...(table.tableHeader?.cells ?? []), ...table.tableBody.flatMap((r) => r.cells)];
    checkSelectors(
      file,
      table.location.line,
      cells.map((cell) => cell.value)
    );
    for (const column of table.tableHeader?.cells ?? []) {
      if (used.includes(`<${column.value}>`)) continue;
      fail(
        'E6',
        `${file}:${column.location.line}`,
        `column <${column.value}> is unused`,
        'Drop it.'
      );
    }
  }
}

function checkChildren(file, children, names) {
  for (const child of children) {
    if (child.background) {
      const types = effectiveTypes(child.background.steps);
      if (types.some((type) => type !== 'Context')) {
        const where = `${file}:${child.background.location.line}`;
        fail('E6', where, 'a Background holds more than Given', 'Move the action into scenarios.');
      }
      for (const step of child.background.steps) {
        checkSelectors(file, step.location.line, stepTexts(step));
      }
    }
    if (child.scenario) checkScenario(file, child.scenario, names);
    if (child.rule) {
      checkTags(file, child.rule.tags);
      checkChildren(file, child.rule.children, names);
    }
  }
}

/** Parses a feature and checks its shape; returns its pickles with their step locations. */
function checkFeature(file) {
  const newId = IdGenerator.incrementing();
  const parser = new Parser(new AstBuilder(newId), new GherkinClassicTokenMatcher());
  let doc;
  try {
    doc = parser.parse(read(file));
  } catch (err) {
    const errors = err.errors ?? [err];
    for (const error of errors) fail('E6', file, `does not parse: ${error.message}`, 'Fix it.');
    return [];
  }
  const { feature } = doc;
  if (!feature) {
    fail('E6', file, 'has no Feature', 'Start the file with one.');
    return [];
  }
  const where = `${file}:${feature.location.line}`;
  if (!feature.name.trim()) fail('E6', where, 'the Feature has no name', 'Name it.');
  if (!feature.description.trim()) {
    fail('E6', where, 'the Feature has no description', 'Say what it covers, and against what.');
  }
  checkTags(file, feature.tags);
  checkChildren(file, feature.children, new Set());
  const lines = new Map(
    gherkinSteps(feature.children).map((step) => [step.id, step.location.line])
  );
  return compile(doc, file, newId).flatMap((pickle) =>
    pickle.steps.map((step) => ({ text: step.text, line: lines.get(step.astNodeIds[0]) }))
  );
}

/** Every step written in a feature, Background and Rule steps included. */
function gherkinSteps(children) {
  return children.flatMap((child) => [
    ...(child.background?.steps ?? []),
    ...(child.scenario?.steps ?? []),
    ...(child.rule ? gherkinSteps(child.rule.children) : []),
  ]);
}

// E4 and E5 — a feature step nothing defines, a definition nothing uses, or one step two match.
function checkMatches(worker, features, steps) {
  const reported = new Set();
  for (const { file, pickleSteps } of features) {
    for (const step of pickleSteps) {
      const where = `${file}:${step.line}`;
      const matches = steps.filter((def) => def.matcher.match(step.text));
      for (const def of matches) def.uses += 1;
      if (matches.length === 1 || reported.has(`${where}|${step.text}`)) continue;
      reported.add(`${where}|${step.text}`);
      if (matches.length === 0) {
        fail(
          'E4',
          where,
          `"${step.text}" matches no step`,
          `Define it on a page object in ${worker}.`
        );
      } else {
        const defs = matches.map((def) => def.where).join(', ');
        fail('E4', where, `"${step.text}" matches ${matches.length} steps: ${defs}`, 'Keep one.');
      }
    }
  }
  for (const def of steps) {
    if (def.uses > 0) continue;
    fail('E5', def.where, `@${def.kind}('${def.source}') is used by no feature`, 'Delete it.');
  }
}

function main() {
  const files = listFiles();
  const workers = new Map();
  for (const file of files) {
    const match = file.match(CONFIG);
    if (!match) continue;
    const dir = `workers/${match[1]}`;
    if (!workers.has(dir)) workers.set(dir, []);
    workers.get(dir).push(file);
  }
  if (workers.size === 0) {
    console.error('✗ e2e-bdd:check\n  E0  found no workers/*/playwright*.config.ts: wrong tree?');
    return 2;
  }
  let featureCount = 0;
  let stepCount = 0;
  for (const [dir, configs] of workers) {
    for (const config of configs) checkConfig(config);
    const inE2e = files.filter((file) => file.startsWith(`${dir}/e2e/`));
    const registry = new ParameterTypeRegistry();
    const steps = [];
    const classes = [];
    for (const file of inE2e.filter((f) => /\.[cm]?[jt]sx?$/.test(f))) {
      const sf = parseTs(file);
      checkHandWritten(file, sf);
      if (file.endsWith('.ts')) collectSteps(file, sf, registry, steps, classes);
    }
    checkFixtures(classes);
    const features = inE2e
      .filter((file) => file.endsWith('.feature'))
      .map((file) => ({ file, pickleSteps: checkFeature(file) }));
    if (features.length === 0) {
      fail('E0', dir, 'has a Playwright config and no .feature file', 'Write its scenarios.');
    }
    checkMatches(dir, features, steps);
    featureCount += features.length;
    stepCount += steps.length;
  }
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ workers: workers.size, features: featureCount, problems }));
    return problems.length ? 1 : 0;
  }
  if (problems.length) {
    console.error('✗ e2e-bdd:check');
    for (const p of problems) console.error(`  ${p.rule}  ${p.where}  ${p.what}. ${p.fix}`);
    console.error(`\n  ${problems.length} problem(s). The rules: docs/oracles.md#bdd-end-to-end.`);
    return 1;
  }
  console.log(
    `✓ e2e-bdd:check — ${workers.size} suites, ${featureCount} features, ${stepCount} steps, all Gherkin`
  );
  return 0;
}

process.exitCode = main();
