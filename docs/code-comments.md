# Code comments

What a comment in this repository may say. Code says what happens; a comment exists only for what
the code cannot say. `pnpm run comments:check` holds every tracked source file to this page
([its rules](oracles.md#code-comments)).

## The six kinds

A comment is one of these, or it is deleted.

| Kind        | Says                                                                     | Example                                                                    |
| ----------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Contract    | What an exported symbol returns or guarantees, in one sentence           | `/** The repo root, from this module's location, never from cwd. */`       |
| Why         | The reason the obvious alternative is wrong, when the code can't show it | `// A fixed path: wrangler resolves the registry before any flag is read.` |
| Consequence | What breaks if this changes                                              | `// Keep in step with ci.yml's job name; the ruleset requires it.`         |
| Pointer     | One line naming the doc that owns a longer account                       | `// Why bindings are by name: docs/d1-migrations.md`                       |
| Directive   | A tool pragma, with its reason on the same line                          | `// eslint-disable-next-line no-console -- the CLI's output`               |
| To-do       | Work an open issue tracks                                                | `// TODO(#12): use the shared date helper`                                 |

A contract names parameters only when their names and types don't say it. Prefer the one-line
`/** … */` form when one line is enough.

## Never

- **History.** What the code used to do, what replaced it, which PR changed it, why it moved. That is
  git log's job, and `git log -L` finds it for any line.
- **Dates, run ids and measurement stories.** A measured series belongs in a report, not a
  comment. A number that sizes a constant may stay, as a fact without a date: "about 20 times a
  plain read".
- **Incidents.** How a bug was found, who noticed, what went wrong once. Keep the rule the incident
  taught, written as a consequence.
- **Orders to the reader.** No NOTE, IMPORTANT or WARNING, no "Never…", "Always…", "Do not…", and
  nothing addressed to agents. Write the consequence ("renaming `x` breaks the deploy filter"), and
  if a rule must hold, make a test or an oracle hold it.
- **Emphasis in capitals.** Put identifiers in backticks and write every other word in lower case.
  Acronyms are fine.
- **Restating the code.** A comment that repeats the next line costs the reader twice.
- **Issue numbers** anywhere but `TODO(#N):`.

## How much

A run of comment lines stops at 8, a comment line at 100 columns, and a file's comment lines at the
larger of 4 and 10% of its code lines. Directives and JSDoc type tags (`@param {string}` in a `// @ts-check` file) count for
neither, since they are code; nor does a lab preview's JSDoc, which the lab displays
(`comments.displayedDocs` in `config/doc-oracle.json`). When an explanation needs more than that, it
is a document: write it in the doc that owns the topic and leave a pointer.

## Style

- Present tense, plain sentences, no "we".
- Identifiers, paths, flags and literal values in backticks.
- One idea per comment, next to the line it is about.

## Rewriting an old comment

Ask what the reader of the next line needs and cannot see. Keep that, in one or two sentences, and
delete the rest. The history is still in git log and the long account in a doc. The [`tidy-comments` skill](../.agents/skills/tidy-comments/SKILL.md) is the
procedure for a whole area.
