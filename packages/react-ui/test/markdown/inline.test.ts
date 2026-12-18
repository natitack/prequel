// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { parseInline, safeHref } from '../../src/markdown/inline';

describe('parseInline — emphasis', () => {
  it('recognizes every supported delimiter', () => {
    expect(parseInline('**bold**')).toEqual([{ type: 'strong', value: 'bold' }]);
    expect(parseInline('__bold__')).toEqual([{ type: 'strong', value: 'bold' }]);
    expect(parseInline('*italic*')).toEqual([{ type: 'em', value: 'italic' }]);
    expect(parseInline('_italic_')).toEqual([{ type: 'em', value: 'italic' }]);
    expect(parseInline('~~gone~~')).toEqual([{ type: 'strike', value: 'gone' }]);
    expect(parseInline('`code`')).toEqual([{ type: 'code', value: 'code' }]);
  });

  it('prefers ** over * so bold is not read as nested italics', () => {
    expect(parseInline('**bold**')[0].type).toBe('strong');
  });

  it('tokenizes a mixed line in order', () => {
    expect(parseInline('a **b** and *c*.')).toEqual([
      { type: 'text', value: 'a ' },
      { type: 'strong', value: 'b' },
      { type: 'text', value: ' and ' },
      { type: 'em', value: 'c' },
      { type: 'text', value: '.' },
    ]);
  });

  it('leaves an unmatched delimiter as literal text', () => {
    expect(parseInline('**unclosed')).toEqual([{ type: 'text', value: '**unclosed' }]);
  });

  it('returns nothing for an empty line', () => {
    expect(parseInline('')).toEqual([]);
  });
});

describe('parseInline — links', () => {
  it('accepts http, https and mailto', () => {
    expect(parseInline('[a](https://example.com)')).toEqual([
      { type: 'link', text: 'a', href: 'https://example.com' },
    ]);
    expect(parseInline('[a](http://example.com)')[0].type).toBe('link');
    expect(parseInline('[a](mailto:x@example.com)')[0].type).toBe('link');
  });

  it('renders a relative target as text — a report has no in-app destinations', () => {
    expect(parseInline('[a](/settings)')).toEqual([{ type: 'text', value: '[a](/settings)' }]);
  });

  it('renders every dangerous scheme as text, in each evasion spelling', () => {
    const payloads = [
      '[x](javascript:alert(1))',
      '[x](JaVaScRiPt:alert(1))',
      '[x](  javascript:alert(1))',
      '[x](java\u0000script:alert(1))',
      '[x](java\nscript:alert(1))',
      '[x](data:text/html,<script>)',
      '[x](vbscript:msgbox)',
    ];
    for (const payload of payloads) {
      const tokens = parseInline(payload);
      expect(
        tokens.every((t) => t.type !== 'link'),
        payload
      ).toBe(true);
    }
  });
});

describe('parseInline — links a model actually writes', () => {
  const link = (href: string, text = href) => ({ type: 'link', text, href });

  it('links a bare URL, handing trailing punctuation back to the text', () => {
    expect(parseInline('See https://a.com/x.')).toEqual([
      { type: 'text', value: 'See ' },
      link('https://a.com/x'),
      { type: 'text', value: '.' },
    ]);
  });

  it('hands back a mixed run of punctuation and unopened parentheses', () => {
    expect(parseInline('https://a.com/x).),!')).toEqual([
      link('https://a.com/x'),
      { type: 'text', value: ').),!' },
    ]);
  });

  it.each([
    ['punctuation before a letter', `${'!'.repeat(100_000)}x`],
    ['unopened parentheses', ')'.repeat(100_000)],
  ])('reads a URL with a long run of %s in linear time', (_name, tail) => {
    const start = performance.now();
    parseInline(`https://a.com/${tail}`);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('links an angle-bracketed URL without its brackets', () => {
    expect(parseInline('<https://a.com/?q=1>')).toEqual([link('https://a.com/?q=1')]);
  });

  it("keeps a URL's own parentheses and drops one it never opened", () => {
    expect(parseInline('(https://en.wikipedia.org/wiki/Foo_(bar))')).toEqual([
      { type: 'text', value: '(' },
      link('https://en.wikipedia.org/wiki/Foo_(bar)'),
      { type: 'text', value: ')' },
    ]);
    expect(parseInline('[Foo](https://en.wikipedia.org/wiki/Foo_(bar))')).toEqual([
      link('https://en.wikipedia.org/wiki/Foo_(bar)', 'Foo'),
    ]);
  });

  it('links a target with a title, dropping the title', () => {
    expect(parseInline('[a](https://a.com "A site")')).toEqual([link('https://a.com', 'a')]);
  });

  it('links inside bold and italic', () => {
    expect(parseInline('**[Source](https://a.com)**')).toEqual([
      {
        type: 'strong',
        value: '[Source](https://a.com)',
        children: [link('https://a.com', 'Source')],
      },
    ]);
    expect(parseInline('*see https://a.com*')).toEqual([
      {
        type: 'em',
        value: 'see https://a.com',
        children: [{ type: 'text', value: 'see ' }, link('https://a.com')],
      },
    ]);
  });

  it('does not open emphasis on an intraword underscore', () => {
    expect(parseInline('my_notes at [x](https://a.com/foo_bar)')).toEqual([
      { type: 'text', value: 'my_notes at ' },
      link('https://a.com/foo_bar', 'x'),
    ]);
    expect(parseInline('https://a.com/_next_/x')).toEqual([link('https://a.com/_next_/x')]);
  });

  it('leaves a URL in inline code alone', () => {
    expect(parseInline('`https://a.com`')).toEqual([{ type: 'code', value: 'https://a.com' }]);
  });

  it('never links a dangerous scheme on any of the new paths', () => {
    for (const payload of [
      '<javascript:alert(1)>',
      '**[x](javascript:alert(1))**',
      '[x](javascript:alert(1) "t")',
      '*<data:text/html,x>*',
    ]) {
      const tokens = parseInline(payload);
      const links = tokens.flatMap((t) =>
        t.type === 'link' ? [t] : 'children' in t && t.children ? t.children : []
      );
      expect(
        links.every((t) => t.type !== 'link'),
        payload
      ).toBe(true);
    }
  });
});

describe('parseInline — images are never links', () => {
  it('downgrades an image to its alt text', () => {
    expect(parseInline('![Chart](https://evil.example/x.png)')).toEqual([
      { type: 'text', value: 'Chart' },
    ]);
  });

  it('downgrades a javascript: image too', () => {
    // The unescaped `)` inside the URL ends the target early, exactly as
    // markdown says it should, so the tail survives as literal text. What
    // matters is the property, not the token count: no link, no image, and the
    // scheme is not reachable.
    const tokens = parseInline('![x](javascript:alert(1))');
    expect(tokens.every((t) => t.type === 'text')).toBe(true);
    expect(tokens.map((t) => ('value' in t ? t.value : '')).join('')).not.toContain('javascript:');
  });
});

describe('safeHref', () => {
  it('passes the allowed schemes through unchanged', () => {
    expect(safeHref('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
  });

  it('rejects anything else', () => {
    for (const raw of [
      'javascript:alert(1)',
      'data:text/html,x',
      'vbscript:x',
      'file:///etc',
      '',
    ]) {
      expect(safeHref(raw), raw).toBeNull();
    }
  });

  it('rejects a scheme smuggled past a naive check with control characters', () => {
    expect(safeHref('java\u0000script:alert(1)')).toBeNull();
    expect(safeHref('\njavascript:alert(1)')).toBeNull();
    expect(safeHref('  javascript:alert(1)')).toBeNull();
  });

  it('rejects relative targets', () => {
    expect(safeHref('/foo')).toBeNull();
    expect(safeHref('foo.md')).toBeNull();
  });
});

/**
 * Math follows Pandoc's rule, because KaTeX has none: auto-render leaves
 * single `$` off entirely, and pairs the first closing delimiter it finds.
 */
describe('parseInline — math', () => {
  it('tokenizes $x$ and $a + b$ as inline math', () => {
    expect(parseInline('$x$')).toEqual([{ type: 'math', value: 'x', display: false }]);
    expect(parseInline('so $a + b$ holds')).toEqual([
      { type: 'text', value: 'so ' },
      { type: 'math', value: 'a + b', display: false },
      { type: 'text', value: ' holds' },
    ]);
  });

  it('leaves $5 and $10 literal: the closing $ follows a space', () => {
    expect(parseInline('$5 and $10')).toEqual([{ type: 'text', value: '$5 and $10' }]);
  });

  it('rejects a closing $ followed by a digit, and an opening $ followed by a space', () => {
    expect(parseInline('$20-$30')).toEqual([{ type: 'text', value: '$20-$30' }]);
    expect(parseInline('$ x$')).toEqual([{ type: 'text', value: '$ x$' }]);
  });

  it('finds the math after a currency amount on the same line', () => {
    expect(parseInline('costs $5, so $x_1$')).toEqual([
      { type: 'text', value: 'costs $5, so ' },
      { type: 'math', value: 'x_1', display: false },
    ]);
  });

  it('reads \\$ as a literal dollar, never an opening delimiter', () => {
    expect(parseInline('\\$x$')).toEqual([{ type: 'text', value: '$x$' }]);
    expect(parseInline('pay \\$5 or \\$10')).toEqual([{ type: 'text', value: 'pay $5 or $10' }]);
  });

  it('keeps an escaped dollar inside math as TeX', () => {
    expect(parseInline('$\\$5$')).toEqual([{ type: 'math', value: '\\$5', display: false }]);
  });

  it('leaves an unterminated $ literal, so a streaming reply shows text until it closes', () => {
    expect(parseInline('so $x^2 + ')).toEqual([{ type: 'text', value: 'so $x^2 + ' }]);
    expect(parseInline('so $x^2 + y$')[1]).toEqual({
      type: 'math',
      value: 'x^2 + y',
      display: false,
    });
  });

  it('tokenizes $$…$$ inside a line as display math', () => {
    expect(parseInline('where $$E = mc^2$$ holds')).toEqual([
      { type: 'text', value: 'where ' },
      { type: 'math', value: 'E = mc^2', display: true },
      { type: 'text', value: ' holds' },
    ]);
  });

  it('wins over emphasis delimiters inside the TeX', () => {
    expect(parseInline('$a*b$ and $c*d$')).toEqual([
      { type: 'math', value: 'a*b', display: false },
      { type: 'text', value: ' and ' },
      { type: 'math', value: 'c*d', display: false },
    ]);
  });

  it('leaves $ inside inline code alone', () => {
    expect(parseInline('`$x$`')).toEqual([{ type: 'code', value: '$x$' }]);
  });
});

describe('parseInline — math off', () => {
  const RANGE = 'ranges such as Sales!$B$2:$B$13, or Sales!$B$1';

  it('leaves dollar signs as text, where a reply would read them as TeX', () => {
    expect(parseInline(RANGE).some((token) => token.type === 'math')).toBe(true);
    expect(parseInline(RANGE, { math: false })).toEqual([{ type: 'text', value: RANGE }]);
  });

  it('still reads the rest of the markup', () => {
    expect(parseInline('see **this** and `$x`', { math: false }).map((t) => t.type)).toEqual([
      'text',
      'strong',
      'text',
      'code',
    ]);
  });
});

describe('parseInline — \\( \\)', () => {
  it('reads \\(…\\) as inline math in a reply', () => {
    expect(parseInline('so \\(x^2\\) holds')).toEqual([
      { type: 'text', value: 'so ' },
      { type: 'math', value: 'x^2', display: false },
      { type: 'text', value: ' holds' },
    ]);
  });

  it('opens on no escaped backslash and closes on no space, nor past the first \\)', () => {
    expect(parseInline('\\\\(x\\)')).toEqual([{ type: 'text', value: '\\\\(x\\)' }]);
    expect(parseInline('\\( x\\) and \\(x \\)').every((t) => t.type === 'text')).toBe(true);
    expect(parseInline('\\(a \\) and \\(b\\)')).toEqual([
      { type: 'text', value: '\\(a \\) and ' },
      { type: 'math', value: 'b', display: false },
    ]);
  });

  it('leaves it as text with math off, inside inline code, and unclosed', () => {
    expect(parseInline('\\(x\\)', { math: false })).toEqual([{ type: 'text', value: '\\(x\\)' }]);
    expect(parseInline('`\\(x\\)`')).toEqual([{ type: 'code', value: '\\(x\\)' }]);
    expect(parseInline('so \\(x^2 + ')).toEqual([{ type: 'text', value: 'so \\(x^2 + ' }]);
  });

  // CommonMark's `\[` is an escaped bracket; display math in brackets is a block of its own.
  it('never reads \\[…\\] inside a line as math', () => {
    for (const text of ['see \\[1\\]', '\\[x\\] done']) {
      expect(parseInline(text)).toEqual([{ type: 'text', value: text }]);
      expect(parseInline(text, { literalDollar: true })).toEqual([{ type: 'text', value: text }]);
    }
  });
});

/** A person's message: a `$`, a `$$` or a `\(` is pasted shell or a price, never an opening. */
describe('parseInline — literalDollar', () => {
  const literal = { literalDollar: true };
  const SHELL = '$ export PATH=$HOME/.local/bin:$PATH';
  const SED = "sed 's/\\(foo\\)/\\1/' notes.txt";
  const PID = 'echo $$ && kill -9 $$';

  it('leaves pasted shell literal, where a reply reads TeX', () => {
    for (const text of [SHELL, SED, PID]) {
      expect(parseInline(text).some((token) => token.type === 'math')).toBe(true);
      expect(parseInline(text, literal)).toEqual([{ type: 'text', value: text }]);
    }
  });

  it('still reads a tight $$…$$ as display math', () => {
    expect(parseInline('so $$x^2$$ holds', literal)).toEqual([
      { type: 'text', value: 'so ' },
      { type: 'math', value: 'x^2', display: true },
      { type: 'text', value: ' holds' },
    ]);
    expect(parseInline('$$ x^2$$ and $$x^2 $$', literal).every((t) => t.type === 'text')).toBe(
      true
    );
  });
});

describe('parseInline — wikilinks', () => {
  it('reads [[target]], [[target|text]] and [[target#heading]] when asked', () => {
    expect(
      parseInline('See [[paint]], [[cabinet-supplier|the supplier]] and [[grout#Steps]].', {
        wikiLinks: true,
      })
    ).toEqual([
      { type: 'text', value: 'See ' },
      { type: 'wikilink', target: 'paint', text: 'paint' },
      { type: 'text', value: ', ' },
      { type: 'wikilink', target: 'cabinet-supplier', text: 'the supplier' },
      { type: 'text', value: ' and ' },
      { type: 'wikilink', target: 'grout', text: 'grout' },
      { type: 'text', value: '.' },
    ]);
  });

  it('leaves [[x]] the text it is unless asked, and a bracket that holds no name', () => {
    expect(parseInline('[[paint]]')).toEqual([{ type: 'text', value: '[[paint]]' }]);
    expect(
      parseInline('[[]] and [[a\nb]]', { wikiLinks: true }).every((t) => t.type === 'text')
    ).toBe(true);
  });

  it('still reads a markdown link beside one', () => {
    expect(
      parseInline('[[a]] [b](https://example.com)', { wikiLinks: true }).map((t) => t.type)
    ).toEqual(['wikilink', 'text', 'link']);
  });
});

/** A span's inside reads code, math and links as its line does, but never another span. */
describe('parseInline — inside a strong, em or strike span', () => {
  const text = (value: string) => ({ type: 'text', value });
  const code = (value: string) => ({ type: 'code', value });
  const math = (value: string, display = false) => ({ type: 'math', value, display });

  it('reads the code and math a reply puts in bold', () => {
    expect(
      parseInline('**Thicker walls (`1.2 mm` $\\rightarrow$ `2.6 mm`)**: for strength')
    ).toEqual([
      {
        type: 'strong',
        value: 'Thicker walls (`1.2 mm` $\\rightarrow$ `2.6 mm`)',
        children: [
          text('Thicker walls ('),
          code('1.2 mm'),
          text(' '),
          math('\\rightarrow'),
          text(' '),
          code('2.6 mm'),
          text(')'),
        ],
      },
      text(': for strength'),
    ]);
    expect(parseInline('**two $45^\\circ$-flared holes**')).toEqual([
      {
        type: 'strong',
        value: 'two $45^\\circ$-flared holes',
        children: [text('two '), math('45^\\circ'), text('-flared holes')],
      },
    ]);
    expect(parseInline('**`2.6 mm`**')).toEqual([
      { type: 'strong', value: '`2.6 mm`', children: [code('2.6 mm')] },
    ]);
  });

  it('reads them inside italic and strikethrough too', () => {
    expect(parseInline('*italic with `code`*')).toEqual([
      { type: 'em', value: 'italic with `code`', children: [text('italic with '), code('code')] },
    ]);
    expect(parseInline('_so \\(x\\) holds_')).toEqual([
      { type: 'em', value: 'so \\(x\\) holds', children: [text('so '), math('x'), text(' holds')] },
    ]);
    expect(parseInline('~~struck $x$~~')).toEqual([
      { type: 'strike', value: 'struck $x$', children: [text('struck '), math('x')] },
    ]);
    expect(parseInline('**see $$E = mc^2$$**')).toEqual([
      {
        type: 'strong',
        value: 'see $$E = mc^2$$',
        children: [text('see '), math('E = mc^2', true)],
      },
    ]);
  });

  it('keeps prices prices: Pandoc’s rule holds inside a span', () => {
    expect(parseInline('**a $5 and $10 b**')).toEqual([
      { type: 'strong', value: 'a $5 and $10 b' },
    ]);
  });

  it('follows the line’s mode: a person’s `$` and math off stay text', () => {
    const literal = { literalDollar: true };
    expect(parseInline('**$x$**', literal)).toEqual([{ type: 'strong', value: '$x$' }]);
    expect(parseInline('**\\(x\\)**', literal)).toEqual([{ type: 'strong', value: '\\(x\\)' }]);
    expect(parseInline('**so $$x^2$$**', literal)).toEqual([
      { type: 'strong', value: 'so $$x^2$$', children: [text('so '), math('x^2', true)] },
    ]);
    expect(parseInline('**$x$ and `c`**', { math: false })).toEqual([
      { type: 'strong', value: '$x$ and `c`', children: [text('$x$ and '), code('c')] },
    ]);
  });

  it('reads \\$ as a dollar inside a span, as it does outside one', () => {
    expect(parseInline('**pay \\$5**')).toEqual([
      { type: 'strong', value: 'pay \\$5', children: [text('pay $5')] },
    ]);
  });

  it('reads a link and, when asked, a wikilink', () => {
    expect(parseInline('**see [docs](https://a.com) and `x`**')).toEqual([
      {
        type: 'strong',
        value: 'see [docs](https://a.com) and `x`',
        children: [
          text('see '),
          { type: 'link', text: 'docs', href: 'https://a.com' },
          text(' and '),
          code('x'),
        ],
      },
    ]);
    expect(parseInline('**[[paint|Hague Blue]]**', { wikiLinks: true })).toEqual([
      {
        type: 'strong',
        value: '[[paint|Hague Blue]]',
        children: [{ type: 'wikilink', target: 'paint', text: 'Hague Blue' }],
      },
    ]);
    expect(parseInline('**[[paint]]**')).toEqual([{ type: 'strong', value: '[[paint]]' }]);
  });

  it('downgrades an image inside a span to its alt text, as outside one', () => {
    expect(parseInline('**![Chart](https://evil.example/x.png)**')).toEqual([
      { type: 'strong', value: '![Chart](https://evil.example/x.png)', children: [text('Chart')] },
    ]);
  });

  it('nests one level only: emphasis inside emphasis, and markup inside code, stay text', () => {
    expect(parseInline('__a *b* c__')).toEqual([{ type: 'strong', value: 'a *b* c' }]);
    expect(parseInline('*a __b__ ~~c~~*')).toEqual([{ type: 'em', value: 'a __b__ ~~c~~' }]);
    expect(parseInline('**`$x$ _y_ [[z]]`**', { wikiLinks: true })).toEqual([
      { type: 'strong', value: '`$x$ _y_ [[z]]`', children: [code('$x$ _y_ [[z]]')] },
    ]);
  });

  it('reads a span with a starred code span and an unclosed one as it always has', () => {
    expect(parseInline('**x `a*b` y**')).toEqual([
      text('*'),
      { type: 'em', value: 'x `a' },
      text('b` y**'),
    ]);
    expect(parseInline('**Thicker walls (`1.2 mm` $\\rightarrow$')).toEqual([
      text('**Thicker walls ('),
      code('1.2 mm'),
      text(' '),
      math('\\rightarrow'),
    ]);
  });
});
