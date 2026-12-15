import { MarkdownView } from '@workers/react-ui';

// Renders LLM-authored markdown as React children only, never `dangerouslySetInnerHTML`.
// Unrecognised syntax renders as literal text: the XSS guarantee, not a bug.

/** The canonical use: a section of a generated coaching report. */
export function Default() {
  return (
    <MarkdownView
      text={`## Weekly summary

You logged **five** sessions this week, up from three — a 12.8 km increase in
total distance. Your easy runs stayed genuinely easy, which is what makes the
harder session on Thursday work.

Keep the ratio where it is: three easy efforts for every hard one.`}
    />
  );
}

/** Every block type the parser supports, in one document. */
export function BlockTypes() {
  return (
    <MarkdownView
      text={`# Training load

## Ordered progression

1. Build aerobic base for four weeks
2. Introduce one tempo session
3. Add strides twice weekly

## Unordered notes

- Sleep is the cheapest recovery you have
- Hydration matters more in humidity than in heat
- Cadence drills belong on easy days

> Consistency beats intensity over a twelve-week block.

---

Distance is measured from GPS traces, not from stride estimates.`}
    />
  );
}

/** Inline formatting: emphasis, strong, code spans, and scheme-checked links. */
export function InlineFormatting() {
  return (
    <MarkdownView
      text={`Pace targets are stored in \`seconds_per_km\` and rendered with *locale
formatting*, so a **5:12 / km** target is the integer \`312\`.

Full definitions live in the [metrics reference](https://example.com/metrics).

Anything the parser does not recognise — like <script>alert(1)</script> — renders
as literal text.`}
    />
  );
}

/** Bold, italic and struck text hold code spans, math and links, one level deep. */
export function InsideEmphasis() {
  return (
    <MarkdownView
      text={`- **Thicker walls (\`1.2 mm\` $\\rightarrow$ \`2.6 mm\`)**: twice the material at the hinge.
- **two $45^\\circ$-flared holes** through the lid, each with *an \`M3\` insert*
- ~~a $4 \\times 4$ grid~~ a **[hex pattern](https://example.com/lid)**, at **\`0.4 mm\`** walls`}
    />
  );
}

/** Fenced code and tables, the two block types with their own layout. */
export function CodeAndTables() {
  return (
    <MarkdownView
      text={`### Session breakdown

| Day       | Session    | Distance | Pace     |
| --------- | ---------- | -------- | -------- |
| Monday    | Easy       | 8.2 km   | 5:48 /km |
| Wednesday | Intervals  | 10.1 km  | 4:31 /km |
| Saturday  | Long       | 21.4 km  | 5:22 /km |

Fetch the same rows from the API:

\`\`\`ts
const res = await fetch('/api/runs?week=2026-W30');
const { runs } = await res.json();
\`\`\``}
    />
  );
}

/** `written` is for a document someone wrote: indented blocks are code, `$` is a dollar. */
export function Written() {
  return (
    <MarkdownView
      written
      scale="sm"
      text={`# db

An in-memory SQLite database for analysing data with SQL.

    import { open, load, query } from "/lib/db.js";
    open();

    query("select region, sum(total) t from sales group by 1");

## Functions

### query(sql, params?) → { columns, rows, truncated? }

Runs exactly one statement. Ranges read as Sales!$B$2:$B$13.`}
    />
  );
}
