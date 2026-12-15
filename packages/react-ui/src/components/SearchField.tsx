/**
 * A text field for narrowing a list: a glyph inside it, and a clear button once it has text.
 * Escape clears a field with text; when empty it is left to the page, so a dialog still closes.
 * WebKit's own search decorations are hidden: they add a second clear button and pad the text.
 */

import { type InputHTMLAttributes, type Ref, useRef } from 'react';
import { Search, X } from 'lucide-react';
import { cva } from 'class-variance-authority';
import { cn } from '../lib/cn';

// The box carries the focus ring, not the input, so the ring also covers the glyph.
// An outline takes no room, so the 44px hit area below `md` stays whole.
export const searchFieldVariants = cva([
  'flex w-full min-w-0 items-center gap-2 ps-3 font-sans',
  'rounded-control bg-surface-page text-neutral-11',
  'outline outline-1 -outline-offset-1 outline-border-interactive transition-colors',
  'focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-primary-8',
  'has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50',
]);

// `text-base` below `md` is the 16px floor that stops iOS zooming on focus.
export const searchFieldInputVariants = cva([
  'min-h-11 w-full min-w-0 flex-1 bg-transparent py-0 pe-3 md:min-h-9 pointer-coarse:min-h-11',
  'text-base text-neutral-12 placeholder:text-neutral-10 md:text-sm',
  'focus:outline-none disabled:cursor-not-allowed',
  '[&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none',
]);

export const searchFieldClearVariants = cva([
  '-ms-3 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control md:h-9 md:w-9 pointer-coarse:h-11 pointer-coarse:w-11',
  'text-neutral-11 hover:bg-surface-control hover:text-neutral-12',
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-8',
]);

export function SearchGlyph() {
  return <Search className="h-4 w-4 shrink-0" aria-hidden />;
}

export interface SearchFieldProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange' | 'type' | 'size'
> {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  className?: string;
  ref?: Ref<HTMLInputElement>;
}

export function SearchField({
  label,
  value,
  onValueChange,
  placeholder,
  className,
  onKeyDown,
  disabled,
  ref,
  ...props
}: SearchFieldProps) {
  const own = useRef<HTMLInputElement | null>(null);
  const clear = () => {
    onValueChange('');
    own.current?.focus();
  };
  return (
    <div className={cn(searchFieldVariants(), className)}>
      <SearchGlyph />
      <input
        ref={(node) => {
          own.current = node;
          if (typeof ref === 'function') ref(node);
          else if (ref) ref.current = node;
        }}
        type="search"
        aria-label={label}
        placeholder={placeholder ?? label}
        autoComplete="off"
        enterKeyHint="search"
        spellCheck={false}
        value={value}
        disabled={disabled}
        onChange={(event) => onValueChange(event.currentTarget.value)}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (event.defaultPrevented || event.key !== 'Escape' || value === '') return;
          event.preventDefault();
          event.stopPropagation();
          onValueChange('');
        }}
        className={searchFieldInputVariants()}
        {...props}
      />
      {value !== '' && !disabled && (
        <button
          type="button"
          aria-label="Clear search"
          className={searchFieldClearVariants()}
          onClick={clear}
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      )}
    </div>
  );
}
