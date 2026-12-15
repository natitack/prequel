// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { parseBlocks } from '../../src/markdown/blocks';

describe('parseBlocks — headings', () => {
  it('maps # through ###### to levels 1-6', () => {
    for (let level = 1; level <= 6; level++) {
      const blocks = parseBlocks(`${'#'.repeat(level)} Title`);
      expect(blocks).toEqual([{ type: 'heading', level, text: 'Title' }]);
    }
  });

  it('treats seven hashes as a paragraph', () => {
    expect(parseBlocks('####### Nope')[0].type).toBe('paragraph');
  });

  it('requires a space after the hashes', () => {
    expect(parseBlocks('#NoSpace')[0]).toEqual({ type: 'paragraph', text: '#NoSpace' });
  });
});

describe('parseBlocks — paragraphs', () => {
  it('joins consecutive prose lines into one paragraph', () => {
    const blocks = parseBlocks('This is a long\nsoft-wrapped sentence.');
    expect(blocks).toEqual([{ type: 'paragraph', text: 'This is a long soft-wrapped sentence.' }]);
  });

  it('splits paragraphs on a blank line', () => {
    const blocks = parseBlocks('First.\n\nSecond.');
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'paragraph']);
  });

  it('ends a paragraph when a heading follows without a blank line', () => {
    const blocks = parseBlocks('Prose.\n## Section');
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'heading']);
  });

  it('returns nothing for empty or whitespace-only input', () => {
    expect(parseBlocks('')).toEqual([]);
    expect(parseBlocks('   \n\n  ')).toEqual([]);
  });

  it('parses CRLF input identically to LF', () => {
    expect(parseBlocks('# T\r\n\r\n- a\r\n- b')).toEqual(parseBlocks('# T\n\n- a\n- b'));
  });
});

describe('parseBlocks — lists', () => {
  it('collects -, * and + bullets into one list', () => {
    for (const marker of ['-', '*', '+']) {
      const blocks = parseBlocks(`${marker} one\n${marker} two`);
      expect(blocks).toEqual([{ type: 'list', ordered: false, start: 1, items: ['one', 'two'] }]);
    }
  });

  it('parses an ordered list and keeps its start number', () => {
    const blocks = parseBlocks('3. three\n4. four');
    expect(blocks).toEqual([{ type: 'list', ordered: true, start: 3, items: ['three', 'four'] }]);
  });

  it('accepts the 1) spelling', () => {
    expect(parseBlocks('1) one')[0]).toMatchObject({ type: 'list', ordered: true });
  });

  it('ends a list at a blank line', () => {
    const blocks = parseBlocks('- one\n\n- two');
    expect(blocks).toHaveLength(2);
  });

  it('starts a list immediately after a paragraph with no blank line', () => {
    const blocks = parseBlocks('Prose.\n- one');
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'list']);
  });

  it('flattens indentation rather than nesting', () => {
    const blocks = parseBlocks('- one\n  - nested');
    expect(blocks).toEqual([{ type: 'list', ordered: false, start: 1, items: ['one', 'nested'] }]);
  });
});

describe('parseBlocks — code fences', () => {
  it('keeps markdown inside a fence verbatim', () => {
    const blocks = parseBlocks('```\n# not a heading\n- not a list\n**not bold**\n```');
    expect(blocks).toEqual([
      { type: 'code', text: '# not a heading\n- not a list\n**not bold**', lang: undefined },
    ]);
  });

  it('records the info string as the language', () => {
    expect(parseBlocks('```ts\nconst a = 1;\n```')[0]).toMatchObject({ lang: 'ts' });
  });

  it('accepts the ~~~ spelling', () => {
    expect(parseBlocks('~~~\nx\n~~~')[0].type).toBe('code');
  });

  // Load-bearing while a report streams: the closing fence has not arrived yet.
  it('consumes an unterminated fence to end of input', () => {
    const blocks = parseBlocks('```\nstill streaming');
    expect(blocks).toEqual([{ type: 'code', text: 'still streaming', lang: undefined }]);
  });
});

describe('parseBlocks — directives', () => {
  it('captures a :::{data-chart} block whole', () => {
    const md = ':::{data-chart}\n:type: barY\n:data: weekly\n:::';
    expect(parseBlocks(md)).toEqual([{ type: 'directive', name: 'data-chart', raw: md }]);
  });

  // The streaming case that made the old renderer emit six stray paragraphs.
  it('consumes an unterminated directive to end of input', () => {
    const blocks = parseBlocks(':::{data-chart}\n:type: barY');
    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('directive');
  });

  it('does not treat a bare ::: as a directive', () => {
    expect(parseBlocks(':::')[0].type).toBe('paragraph');
  });
});

describe('parseBlocks — rules', () => {
  it('recognizes ---, *** and ___', () => {
    for (const rule of ['---', '***', '___', '----']) {
      expect(parseBlocks(rule)).toEqual([{ type: 'rule' }]);
    }
  });

  it('leaves two dashes as a paragraph', () => {
    expect(parseBlocks('--')[0].type).toBe('paragraph');
  });
});

describe('parseBlocks — tables', () => {
  it('parses a header, a delimiter row and body rows', () => {
    const md = '| Week | Km |\n| --- | --- |\n| W20 | 32 |\n| W21 | 41 |';
    expect(parseBlocks(md)).toEqual([
      {
        type: 'table',
        header: ['Week', 'Km'],
        rows: [
          ['W20', '32'],
          ['W21', '41'],
        ],
      },
    ]);
  });

  it('accepts alignment colons and missing outer pipes', () => {
    const md = 'Week | Km\n:--- | ---:\nW20 | 32';
    expect(parseBlocks(md)[0]).toMatchObject({ type: 'table', header: ['Week', 'Km'] });
  });

  it('pads a short row and truncates a long one to the header width', () => {
    const md = '| a | b |\n| --- | --- |\n| 1 |\n| 1 | 2 | 3 |';
    expect(parseBlocks(md)).toEqual([
      {
        type: 'table',
        header: ['a', 'b'],
        rows: [
          ['1', ''],
          ['1', '2'],
        ],
      },
    ]);
  });

  it('leaves a pipe-containing paragraph alone when no delimiter row follows', () => {
    const blocks = parseBlocks('cost | benefit analysis');
    expect(blocks[0].type).toBe('paragraph');
  });
});

describe('parseBlocks — blockquotes', () => {
  it('merges consecutive quote lines', () => {
    expect(parseBlocks('> one\n> two')).toEqual([{ type: 'quote', text: 'one two' }]);
  });

  it('accepts a quote with no space after the marker', () => {
    expect(parseBlocks('>tight')).toEqual([{ type: 'quote', text: 'tight' }]);
  });
});

describe('parseBlocks — display math', () => {
  it('reads a $$ line pair as one math block', () => {
    expect(parseBlocks('$$\nx^2 + y^2 = z^2\n$$')).toEqual([
      { type: 'math', tex: 'x^2 + y^2 = z^2', complete: true },
    ]);
  });

  it('reads $$…$$ alone on a line as a math block', () => {
    expect(parseBlocks('Area:\n$$\\pi r^2$$\nDone.')).toEqual([
      { type: 'paragraph', text: 'Area:' },
      { type: 'math', tex: '\\pi r^2', complete: true },
      { type: 'paragraph', text: 'Done.' },
    ]);
  });

  it('keeps the text after a closing $$ as the next block', () => {
    expect(parseBlocks('$$\na\n$$ so there')).toEqual([
      { type: 'math', tex: 'a', complete: true },
      { type: 'paragraph', text: 'so there' },
    ]);
  });

  it('leaves a line that opens with $$…$$ and continues to the paragraph', () => {
    expect(parseBlocks('$$x$$ is small')).toEqual([{ type: 'paragraph', text: '$$x$$ is small' }]);
  });

  it('consumes an unterminated $$ to end of input as an incomplete block', () => {
    expect(parseBlocks('$$\n\\frac{a}{b}\n\nmore')).toEqual([
      { type: 'math', tex: '\\frac{a}{b}\n\nmore', complete: false },
    ]);
  });

  it('reads \\[ and \\] fence lines, or \\[ … \\] as a whole line, as one math block', () => {
    expect(parseBlocks('\\[\nx^2\n\\]\n\\[ y \\]')).toEqual([
      { type: 'math', tex: 'x^2', complete: true },
      { type: 'math', tex: 'y', complete: true },
    ]);
  });

  // `\[` is CommonMark's escaped bracket, so only a fence that closes is math.
  it('leaves a line opening with \\[ a paragraph unless it is a fence that closes', () => {
    expect(parseBlocks('\\[1] Smith et al.\n\nMore text.')).toEqual([
      { type: 'paragraph', text: '\\[1] Smith et al.' },
      { type: 'paragraph', text: 'More text.' },
    ]);
    expect(parseBlocks('\\[\nx\n\nmore').map((block) => block.type)).toEqual([
      'paragraph',
      'paragraph',
    ]);
    expect(parseBlocks('\\[x\\] done').map((block) => block.type)).toEqual(['paragraph']);
  });

  it('leaves $$ inside a code fence as code', () => {
    expect(parseBlocks('```\n$$x$$\n```')).toEqual([
      { type: 'code', text: '$$x$$', lang: undefined },
    ]);
  });
});

describe('parseBlocks — indented code', () => {
  const DOC = 'Use it like this:\n\n    open();\n\n    query("x");\n\nThen go on.';

  it('leaves indented text a paragraph unless asked, so a reply keeps its continuations', () => {
    expect(parseBlocks(DOC).map((block) => block.type)).toEqual([
      'paragraph',
      'paragraph',
      'paragraph',
      'paragraph',
    ]);
  });

  it('reads it as one code block when asked, keeping the blank line inside it', () => {
    expect(parseBlocks(DOC, { written: true })).toEqual([
      { type: 'paragraph', text: 'Use it like this:' },
      { type: 'code', text: 'open();\n\nquery("x");' },
      { type: 'paragraph', text: 'Then go on.' },
    ]);
  });

  it('keeps indentation past the first four spaces', () => {
    expect(parseBlocks('    if (a) {\n      b();\n    }', { written: true })).toEqual([
      { type: 'code', text: 'if (a) {\n  b();\n}' },
    ]);
  });

  it('does not let an indented line interrupt a paragraph', () => {
    expect(parseBlocks('one\n    two', { written: true })).toEqual([
      { type: 'paragraph', text: 'one two' },
    ]);
  });
});

describe('parseBlocks — a list item that wraps', () => {
  it('joins an indented line to the item above it', () => {
    expect(parseBlocks('- layout: better for edges and\n  for containers.\n- next')).toEqual([
      {
        type: 'list',
        ordered: false,
        start: 1,
        items: ['layout: better for edges and for containers.', 'next'],
      },
    ]);
  });

  it('does the same for an ordered list', () => {
    expect(parseBlocks('1. one\n   more\n2. two')).toEqual([
      { type: 'list', ordered: true, start: 1, items: ['one more', 'two'] },
    ]);
  });

  it('leaves a line that is not indented to the paragraph it starts', () => {
    expect(parseBlocks('- one\nafter').map((block) => block.type)).toEqual(['list', 'paragraph']);
  });

  it('leaves an indented fence to be code', () => {
    expect(parseBlocks('- one\n  ```\n  x\n  ```').map((block) => block.type)).toEqual([
      'list',
      'code',
    ]);
  });
});

describe('parseBlocks — indented code at two spaces', () => {
  it('takes the shallowest indent off every line', () => {
    expect(parseBlocks('  cloud: AWS {\n    lb: Load\n  }', { written: true })).toEqual([
      { type: 'code', text: 'cloud: AWS {\n  lb: Load\n}' },
    ]);
  });

  it('leaves an indented bullet a list', () => {
    expect(parseBlocks('  - one\n  - two', { written: true }).map((b) => b.type)).toEqual(['list']);
  });
});

describe('parseBlocks — written', () => {
  it('does not read $$ as TeX, as a reply does', () => {
    const types = (options?: { written: boolean }) =>
      parseBlocks('$$\nx\n$$', options).map((block) => block.type);
    expect(types()).toEqual(['math']);
    expect(types({ written: true })).not.toContain('math');
    expect(parseBlocks('\\[\nx\n\\]', { written: true }).map((b) => b.type)).toEqual(['paragraph']);
  });

  it('keeps soft-wrapped lines one paragraph or item, where a reply would open math', () => {
    const written = { written: true };
    expect(parseBlocks('a\n\\[\nb', written)).toEqual([{ type: 'paragraph', text: 'a \\[ b' }]);
    expect(parseBlocks('- a\n  \\[\n  b', written)).toEqual([
      { type: 'list', ordered: false, start: 1, items: ['a \\[ b'] },
    ]);
  });
});

/** A person's message: `$$` is math only tight within a line, or as fence lines that close. */
describe('parseBlocks — literalDollar', () => {
  const literal = { literalDollar: true };

  it('reads $$ fence lines that close as math, and nothing else that opens with $$', () => {
    expect(parseBlocks('$$\nx^2\n$$', literal)).toEqual([
      { type: 'math', tex: 'x^2', complete: true },
    ]);
    expect(parseBlocks('echo $$ && kill -9 $$', literal)).toEqual([
      { type: 'paragraph', text: 'echo $$ && kill -9 $$' },
    ]);
    expect(parseBlocks('$$ kill\nmore\n\nlast', literal).map((b) => b.type)).toEqual([
      'paragraph',
      'paragraph',
    ]);
    expect(parseBlocks('$$\nx\n\nmore', literal).map((b) => b.type)).toEqual([
      'paragraph',
      'paragraph',
    ]);
  });

  it('still reads \\[ \\] fence lines as math', () => {
    expect(parseBlocks('\\[\nx\n\\]', literal)).toEqual([
      { type: 'math', tex: 'x', complete: true },
    ]);
  });
});
