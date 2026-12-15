/**
 * A `<pre><code>` block with an optional language label and a copy button.
 * Long lines scroll inside it, or fold with `wrap`; it never widens its parent.
 */

import { cva } from 'class-variance-authority';
import { CopyButton } from './CopyButton';
import { cn } from '../lib/cn';

// `min-w-0` lets the block shrink in a flex or grid parent, so long lines scroll here.
export const codeBlockVariants = cva([
  'flex min-w-0 max-w-full flex-col overflow-hidden',
  'rounded-surface border border-border-structural bg-surface-chrome text-neutral-12',
]);

export const codeBlockHeaderVariants = cva('flex items-center gap-2 pl-3 pr-1 pt-1');

export const codeBlockPreVariants = cva(
  'min-h-0 px-3 pb-3 pt-1 font-mono text-[0.8125rem] leading-relaxed',
  {
    variants: {
      wrap: {
        true: 'overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]',
        false: 'overflow-auto',
      },
    },
    defaultVariants: {
      wrap: false,
    },
  }
);

export interface CodeBlockProps {
  code: string;
  language?: string;
  wrap?: boolean;
  /** Classes for the block — a `max-h-*` makes the code scroll vertically. */
  className?: string;
}

export function CodeBlock({ code, language, wrap = false, className }: CodeBlockProps) {
  return (
    <div className={cn(codeBlockVariants(), className)}>
      <div className={codeBlockHeaderVariants()}>
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-neutral-11">
          {language}
        </span>
        <CopyButton text={code} label="Copy code" />
      </div>
      <pre className={codeBlockPreVariants({ wrap })}>
        <code>{code}</code>
      </pre>
    </div>
  );
}
