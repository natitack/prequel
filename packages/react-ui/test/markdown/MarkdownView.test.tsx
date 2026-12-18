import { beforeAll, describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MarkdownView } from '../../src/markdown/MarkdownView';

// A cold KaTeX import on a busy machine outlasts `waitFor`'s one second, so it is paid for here.
beforeAll(() => import('../../src/markdown/katex'));

describe('MarkdownView', () => {
  it('renders headings at the right level', () => {
    render(<MarkdownView text={'# One\n\n## Two\n\n#### Four'} />);
    expect(screen.getByRole('heading', { level: 1, name: 'One' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Two' })).toBeInTheDocument();
    // Level 4 is a heading, not the literal paragraph "#### Four".
    expect(screen.getByRole('heading', { level: 4, name: 'Four' })).toBeInTheDocument();
  });

  it('renders an ordered list that keeps its start number', () => {
    const { container } = render(<MarkdownView text={'3. three\n4. four'} />);
    const list = container.querySelector('ol');
    expect(list).not.toBeNull();
    expect(list?.getAttribute('start')).toBe('3');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('renders a bullet list', () => {
    const { container } = render(<MarkdownView text={'- one\n- two'} />);
    expect(container.querySelector('ul')).not.toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('renders a table with header and cell roles', () => {
    render(<MarkdownView text={'| Week | Km |\n| --- | --- |\n| W20 | 32 |'} />);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Week', 'Km']);
    expect(screen.getAllByRole('cell').map((c) => c.textContent)).toEqual(['W20', '32']);
  });

  it('breaks a table between words only, scrolling in its own box when wider than its column', () => {
    render(<MarkdownView text={'| Week | Km |\n| --- | --- |\n| W20 | 32 |'} />);
    const table = screen.getByRole('table');
    // Inherited `overflow-wrap: anywhere` from a consumer's prose would let the
    // table shrink by breaking every header a letter a line.
    expect(table).toHaveClass('[overflow-wrap:normal]');
    expect(table.parentElement).toHaveClass('overflow-x-auto');
  });

  it('renders a blockquote', () => {
    const { container } = render(<MarkdownView text="> a note" />);
    expect(container.querySelector('blockquote')?.textContent).toBe('a note');
  });

  it('renders a fenced block verbatim inside pre/code', () => {
    const { container } = render(<MarkdownView text={'```\n# kept\n```'} />);
    expect(container.querySelector('pre code')?.textContent).toBe('# kept');
  });

  it('gives a fenced block a copy button and its language label', () => {
    render(<MarkdownView text={'```python\nprint(1)\n```'} />);
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeInTheDocument();
    expect(screen.getByText('python')).toBeInTheDocument();
  });

  it('renders a thematic break', () => {
    const { container } = render(<MarkdownView text="---" />);
    expect(container.querySelector('hr')).not.toBeNull();
  });

  it('renders every inline style', () => {
    const { container } = render(<MarkdownView text="**b** and *i* and ~~s~~ and `c`" />);
    expect(container.querySelector('strong')?.textContent).toBe('b');
    expect(container.querySelector('em')?.textContent).toBe('i');
    expect(container.querySelector('s')?.textContent).toBe('s');
    expect(container.querySelector('code')?.textContent).toBe('c');
  });

  it('joins a soft-wrapped paragraph into one <p>', () => {
    const { container } = render(<MarkdownView text={'a long\nwrapped line'} />);
    const paragraphs = container.querySelectorAll('p');
    expect(paragraphs).toHaveLength(1);
    expect(paragraphs[0].textContent).toBe('a long wrapped line');
  });

  it('renders a directive block as nothing rather than as raw syntax', () => {
    const { container } = render(
      <MarkdownView text={':::{data-chart}\n:type: barY\n:data: weekly\n:::'} />
    );
    expect(container.textContent).toBe('');
  });

  it('renders nothing at all for empty input', () => {
    const { container } = render(<MarkdownView text="" />);
    expect(container.textContent).toBe('');
  });

  it('applies a caller className to the wrapper', () => {
    const { container } = render(<MarkdownView text="hi" className="custom-cls" />);
    expect(container.firstElementChild?.className).toContain('custom-cls');
  });
});

// MarkdownView writes its classes inline in JSX rather than through CVA, so a
// render is the only way to read them back. These five constructs are the ones
// the design-language sweep touches; pinning their class strings makes each
// swap's diff the evidence that it was a role swap and not a visual change.
describe('MarkdownView design-language class strings', () => {
  const SOURCE = [
    'Inline `code` here.',
    '',
    '> quoted',
    '',
    '```',
    'fenced',
    '```',
    '',
    '| a | b |',
    '| --- | --- |',
    '| 1 | 2 |',
    '',
    '---',
  ].join('\n');

  const cases = [
    ['inline code', 'p code'],
    ['blockquote', 'blockquote'],
    ['fenced code block', 'pre'],
    ['table header cell', 'th'],
    ['table body cell', 'td'],
    ['horizontal rule', 'hr'],
  ] as const;

  // The one or two classes each element's snapshot guaranteed, read from the
  // MarkdownView styles — assert the tokens, never the ordered string.
  const guaranteed: Record<(typeof cases)[number][1], string[]> = {
    'p code': ['bg-surface-control', 'rounded-control'],
    blockquote: ['border-l-2', 'italic'],
    pre: ['font-mono', 'overflow-auto'],
    th: ['font-medium', 'border-border-structural'],
    td: ['border-neutral-4', 'px-2'],
    hr: ['border-border-structural'],
  };

  for (const [label, selector] of cases) {
    it(`asserts the guaranteed token: ${label}`, () => {
      const { container } = render(<MarkdownView text={SOURCE} />);
      const el = container.querySelector(selector);
      expect(el).not.toBeNull();
      expect(el).toHaveClass(...guaranteed[selector]);
    });
  }
});

describe('MarkdownView math', () => {
  it('renders a $$ block as KaTeX display math once KaTeX has loaded', async () => {
    const { container } = render(<MarkdownView text={'$$\nx^2 + y^2 = z^2\n$$'} />);
    await waitFor(() => expect(container.querySelector('.katex-display')).not.toBeNull());
    expect(container.querySelector('.katex-display annotation')?.textContent).toBe(
      'x^2 + y^2 = z^2'
    );
  });

  it('renders inline $x^2$ inside its paragraph, not as display math', async () => {
    const { container } = render(<MarkdownView text="so $x^2$ grows" />);
    await waitFor(() => expect(container.querySelector('p .katex')).not.toBeNull());
    expect(container.querySelector('.katex-display')).toBeNull();
    expect(container.querySelector('p')?.textContent).toMatch(/^so .*grows$/);
  });

  it('keeps $5 and $10 as literal text', () => {
    const { container } = render(<MarkdownView text="It costs $5 and $10." />);
    expect(container.textContent).toBe('It costs $5 and $10.');
    expect(container.querySelector('code')).toBeNull();
  });

  it('renders \\$ as a literal dollar', () => {
    const { container } = render(<MarkdownView text={'pay \\$5'} />);
    expect(container.textContent).toBe('pay $5');
  });

  it('shows an unterminated $$ block as its source text while the reply streams', () => {
    const { container } = render(<MarkdownView text={'$$\n\\frac{a}{b'} />);
    expect(container.querySelector('p')?.textContent).toBe('$$\n\\frac{a}{b');
    expect(container.querySelector('.katex')).toBeNull();
  });

  it('leaves a reference opening with \\[ as text, and the rest of the reply its own', () => {
    const { container } = render(<MarkdownView text={'\\[1] Smith et al.\n\nMore text.'} />);
    expect([...container.querySelectorAll('p')].map((p) => p.textContent)).toEqual([
      '\\[1] Smith et al.',
      'More text.',
    ]);
  });

  // A person's message: pasted shell is text; a tight `$$` and fence lines are still math.
  it('keeps $, \\( and loose $$ literal with literalDollar, and still draws tight $$ and fences', async () => {
    const SHELL = "$ export PATH=$HOME/.local/bin:$PATH && sed 's/\\(a\\)/\\1/' && kill $$ $$";
    const MATH = '$$x^2$$\n\nso \\(y\\) is\n\n\\[\nz\n\\]';
    const reply = render(<MarkdownView text={SHELL} />);
    await waitFor(() => expect(reply.container.querySelector('.katex')).not.toBeNull());
    reply.unmount();

    const { container, rerender } = render(<MarkdownView text={SHELL} literalDollar />);
    expect(container.textContent).toBe(SHELL);
    expect(container.querySelector('.katex, code')).toBeNull();

    rerender(<MarkdownView text={MATH} />);
    await waitFor(() => expect(container.querySelectorAll('.katex')).toHaveLength(3));
    expect(container.querySelectorAll('.katex-display')).toHaveLength(2);
    rerender(<MarkdownView text={MATH} literalDollar />);
    await waitFor(() => expect(container.querySelectorAll('.katex')).toHaveLength(2));
    expect(container.querySelectorAll('.katex-display')).toHaveLength(2);
    expect(container.textContent).toContain('so \\(y\\) is');
  });

  it('draws a wikilink as its host says, and as text with no host', () => {
    const { container, rerender } = render(<MarkdownView text={'Walls: [[paint|Hague Blue]].'} />);
    expect(container.textContent).toBe('Walls: [[paint|Hague Blue]].');
    rerender(
      <MarkdownView
        text={'Walls: [[paint|Hague Blue]].\n\n- [[grout]]'}
        wikiLink={(target, text) => <a href={`#${target}`}>{text}</a>}
      />
    );
    expect(screen.getByRole('link', { name: 'Hague Blue' })).toHaveAttribute('href', '#paint');
    expect(screen.getByRole('link', { name: 'grout' })).toHaveAttribute('href', '#grout');
  });
});

describe('MarkdownView inside a strong, em or strike span', () => {
  const REPLY = [
    '- **Thicker walls (`1.2 mm` $\\rightarrow$ `2.6 mm`)**: twice the material.',
    '- **two $45^\\circ$-flared holes** through the lid',
    '- **`2.6 mm`** at the hinge',
  ].join('\n');

  it('draws the code and math a reply puts in bold, with no delimiter left showing', async () => {
    const { container } = render(<MarkdownView text={REPLY} />);
    await waitFor(() => expect(container.querySelectorAll('strong .katex')).toHaveLength(2));
    expect([...container.querySelectorAll('strong code')].map((c) => c.textContent)).toEqual([
      '1.2 mm',
      '2.6 mm',
      '2.6 mm',
    ]);
    expect(container.textContent).not.toMatch(/[$`]/);
  });

  it('draws a code span and a formula in a span exactly as it draws them on the line', async () => {
    const { container } = render(<MarkdownView text={'`a` and $x$, *`a`* and ~~struck $x$~~'} />);
    await waitFor(() => expect(container.querySelectorAll('.katex')).toHaveLength(2));
    const [line, inEm] = container.querySelectorAll('code');
    expect(inEm.parentElement?.tagName).toBe('EM');
    expect(inEm.className).toBe(line.className);
    const [lineMath, struckMath] = [...container.querySelectorAll('.katex')].map(
      (k) => k.parentElement as HTMLElement
    );
    expect(struckMath.parentElement?.tagName).toBe('S');
    expect(struckMath.className).toBe(lineMath.className);
  });

  it('keeps a person’s $x$ literal in bold, and still draws a tight $$', async () => {
    const { container } = render(<MarkdownView text={'**$x$** and **$$y$$**'} literalDollar />);
    await waitFor(() => expect(container.querySelectorAll('.katex')).toHaveLength(1));
    const [first, second] = container.querySelectorAll('strong');
    expect(first.textContent).toBe('$x$');
    expect(second.querySelector('.katex')).not.toBeNull();
  });

  it('keeps a link a link, and draws a wikilink as its host says', () => {
    render(
      <MarkdownView
        text={'**see [docs](https://a.com) and [[paint|Hague Blue]]**'}
        wikiLink={(target, text) => <a href={`#${target}`}>{text}</a>}
      />
    );
    expect(screen.getByRole('link', { name: 'docs' })).toHaveAttribute('href', 'https://a.com');
    expect(screen.getByRole('link', { name: 'Hague Blue' })).toHaveAttribute('href', '#paint');
    expect(screen.getByRole('link', { name: 'docs' }).closest('strong')).not.toBeNull();
  });

  it('reads \\$ in bold as a dollar', () => {
    const { container } = render(<MarkdownView text={'**pay \\$5**'} />);
    expect(container.querySelector('strong')?.textContent).toBe('pay $5');
  });
});
