// Renders markdown as React elements, with no HTML from the source: React escapes all text.
// `href` is the only attribute a parsed value reaches, and `safeHref` scheme-checks it.
// Math is the one exception (`./Math.tsx`, `trust: false`). No markdown library: those emit
// HTML strings, which would need `dangerouslySetInnerHTML`.
import { Fragment, type ReactElement, type ReactNode } from 'react';
import { CodeBlock } from '../components/CodeBlock';
import { visitedLinkClass } from '../components/TextLink';
import { cn } from '../lib/cn';
import { parseBlocks, type MdBlock } from './blocks';
import { parseInline, type InlineToken, type LinkToken } from './inline';
import { MathFormula } from './Math';

export interface MarkdownViewProps {
  text: string;
  tone?: 'default' | 'muted';
  scale?: 'base' | 'sm';
  /** A document someone wrote, not a model's reply: indented blocks are code, `$` is a dollar. */
  written?: boolean;
  /** A person's message: `$`, `\(` and a loose `$$` are text; tight `$$x$$` and fences are math. */
  literalDollar?: boolean;
  /** Draws Obsidian's `[[target]]` and `[[target|text]]`; without it they stay text. */
  wikiLink?: WikiLink;
  className?: string;
}

/** A wikilink as its host draws it: `target` is the note named, `text` what the link reads. */
export type WikiLink = (target: string, text: string) => ReactNode;

/** How a document's inline text is read and drawn. */
interface InlineOptions {
  written: boolean;
  literalDollar: boolean;
  wikiLink?: WikiLink;
}

function renderLink(token: LinkToken, key: number): ReactElement {
  return (
    <a
      key={key}
      href={token.href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn('text-primary-11 underline underline-offset-2', visitedLinkClass)}
    >
      {token.text}
    </a>
  );
}

/** A strong, em or strike span's content: its children when it holds markup, else its text. */
function renderSpan(
  token: { value: string; children?: InlineToken[] },
  wikiLink: WikiLink | undefined
): ReactNode {
  if (!token.children) return token.value;
  return token.children.map((child, i) => renderToken(child, i, wikiLink));
}

/** One token, drawn the same on the line and inside a span, so code and math look alike in both. */
function renderToken(token: InlineToken, key: number, wikiLink: WikiLink | undefined): ReactNode {
  switch (token.type) {
    case 'strong':
      return <strong key={key}>{renderSpan(token, wikiLink)}</strong>;
    case 'em':
      return <em key={key}>{renderSpan(token, wikiLink)}</em>;
    case 'strike':
      return <s key={key}>{renderSpan(token, wikiLink)}</s>;
    case 'code':
      return (
        <code key={key} className="rounded-control bg-surface-control px-1 py-0.5 text-[0.85em]">
          {token.value}
        </code>
      );
    case 'math':
      return <MathFormula key={key} tex={token.value} display={token.display} />;
    case 'link':
      return renderLink(token, key);
    case 'wikilink':
      return <Fragment key={key}>{wikiLink?.(token.target, token.text) ?? token.text}</Fragment>;
    default:
      return <Fragment key={key}>{token.value}</Fragment>;
  }
}

function renderInline(
  text: string,
  { written, literalDollar, wikiLink }: InlineOptions
): ReactNode[] {
  return parseInline(text, {
    math: !written,
    literalDollar,
    wikiLinks: wikiLink !== undefined,
  }).map((token, i) => renderToken(token, i, wikiLink));
}

const HEADING_CLASS: Record<number, string> = {
  1: 'text-display text-neutral-12',
  2: 'text-heading text-neutral-12',
  3: 'text-subheading text-neutral-12',
  4: 'text-subheading text-neutral-12',
  5: 'font-medium text-neutral-12',
  6: 'font-medium text-neutral-11',
};

// Tailwind sizes, since the `app.css` `.text-*` heading rules have fixed font sizes.
const HEADING_CLASS_SM: Record<number, string> = {
  1: 'text-2xl font-bold tracking-tight text-neutral-12',
  2: 'text-xl font-semibold text-neutral-12',
  3: 'text-lg font-semibold text-neutral-12',
  4: 'text-base font-semibold text-neutral-12',
  5: 'text-base font-medium text-neutral-12',
  6: 'text-base font-medium text-neutral-11',
};

const MUTED: Record<string, string> = {
  'text-neutral-12': 'text-neutral-11',
  'text-neutral-11': 'text-neutral-10',
};

function resolveTone(className: string, tone: 'default' | 'muted'): string {
  if (tone === 'default') return className;
  return className
    .split(' ')
    .map((c) => MUTED[c] ?? c)
    .join(' ');
}

// Lists and formulas take no color of their own, so muted supplies one.
function inheritedTone(tone: 'default' | 'muted'): string | undefined {
  return tone === 'muted' ? 'text-neutral-10' : undefined;
}

function renderBlock(
  block: MdBlock,
  key: number,
  tone: 'default' | 'muted',
  scale: 'base' | 'sm',
  inline: InlineOptions
): ReactNode {
  const headingClass = scale === 'sm' ? HEADING_CLASS_SM : HEADING_CLASS;
  const bodySize = scale === 'sm' ? ' text-sm' : '';
  switch (block.type) {
    case 'heading': {
      const Tag = `h${block.level}` as 'h1';
      return (
        <Tag key={key} className={resolveTone(headingClass[block.level], tone)}>
          {renderInline(block.text, inline)}
        </Tag>
      );
    }
    case 'list':
      return block.ordered ? (
        <ol
          key={key}
          start={block.start}
          className={cn('ml-5 list-decimal space-y-1', bodySize, inheritedTone(tone))}
        >
          {block.items.map((item, i) => (
            <li key={i}>{renderInline(item, inline)}</li>
          ))}
        </ol>
      ) : (
        <ul key={key} className={cn('ml-5 list-disc space-y-1', bodySize, inheritedTone(tone))}>
          {block.items.map((item, i) => (
            <li key={i}>{renderInline(item, inline)}</li>
          ))}
        </ul>
      );
    case 'quote':
      return (
        <blockquote
          key={key}
          className={resolveTone(
            `border-l-2 border-border-structural pl-3 text-neutral-11 italic${bodySize}`,
            tone
          )}
        >
          {renderInline(block.text, inline)}
        </blockquote>
      );
    case 'code':
      return <CodeBlock key={key} code={block.text} language={block.lang} />;
    case 'math':
      // Until its closing `$$` arrives, a streaming block is shown as the text it is.
      return block.complete ? (
        <div key={key} className={cn('overflow-x-auto', inheritedTone(tone))}>
          <MathFormula tex={block.tex} display />
        </div>
      ) : (
        <p
          key={key}
          className={resolveTone(`whitespace-pre-wrap text-neutral-11${bodySize}`, tone)}
        >{`$$\n${block.tex}`}</p>
      );
    case 'table':
      return (
        // Cells break between words only: `overflow-wrap: anywhere` from a chat reply would let
        // the table shrink by breaking every header. Wider than its column, it scrolls in this box.
        <div key={key} className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm [overflow-wrap:normal]">
            <thead>
              <tr>
                {block.header.map((cell, i) => (
                  <th
                    key={i}
                    className={resolveTone(
                      `border-b border-border-structural px-2 py-1 font-medium text-neutral-12${bodySize}`,
                      tone
                    )}
                  >
                    {renderInline(cell, inline)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td
                      key={c}
                      className={resolveTone(
                        `border-b border-neutral-4 px-2 py-1 text-neutral-11${bodySize}`,
                        tone
                      )}
                    >
                      {renderInline(cell, inline)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'rule':
      return <hr key={key} className="border-border-structural" />;
    case 'directive':
      // No directive kind is registered, so a directive renders as nothing.
      return null;
    default:
      return (
        <p key={key} className={resolveTone(`text-neutral-11${bodySize}`, tone)}>
          {renderInline(block.text, inline)}
        </p>
      );
  }
}

export function MarkdownView({
  text,
  tone = 'default',
  scale = 'base',
  written = false,
  literalDollar = false,
  wikiLink,
  className,
}: MarkdownViewProps): ReactElement {
  return (
    <div className={cn('flex flex-col gap-3 leading-relaxed', className)}>
      {parseBlocks(text, { written, literalDollar }).map((block, i) =>
        renderBlock(block, i, tone, scale, { written, literalDollar, wikiLink })
      )}
    </div>
  );
}
